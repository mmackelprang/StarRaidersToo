/**
 * God mode shows where the enemies are: a mark at each one in the view, and for every other one an arrow at the edge, on
 * the side to turn to. Both tell the distance. A diamond in it says that a torpedo follows that enemy.
 *
 * An arrow over a mark goes without its number, so that the one of the mark can be read.
 * Arrows stay within `.enemy-arrows` of layout.css, which leaves out what the player touches and reads. Nothing here blinks
 * or jumps: arrows glide along the edge, also when an enemy crosses exactly behind the ship.
 */

import type { HumonShip } from '@/entities/HumonShip';
import type { Sighting } from '@/scene/Sight';
import { clamp } from '@/utils/MathUtils';

const COLOUR = '#fc0';
/** Of a mark or an arrow with its number. The symbol is above, and its middle is what is placed */
const [WIDTH, HEIGHT] = [36, 44];
const [MIDDLE_X, MIDDLE_Y] = [18, 15];
/** Room between the middles of two arrows, along the edge. Around a corner it takes twice as much */
const APART = HEIGHT + 2;
/** An enemy must be so far out of the view before its mark becomes an arrow, or it would change to and fro */
const OUT_OF_VIEW = 1.05;
/** An enemy closer than this to the line straight behind keeps its side, as a part of its distance */
const STRAIGHT_BEHIND = 0.05;
/** An arrow that covered a mark gets its number back only when it is so many pixels beside it, or it would come and go */
const CLEAR = 6;
/** The most that arrows change in a second: radians, and rounds along the edge. So none is under way for longer than a half */
const TURN_SPEED = 10;
const GLIDE_SPEED = 1;

const FULL_TURN = 2 * Math.PI;
/** The shorter way from one place to another on something round */
const wayRound = (from: number, to: number, round: number) => {
  const way = (((to - from) % round) + round) % round;
  return way > round / 2 ? way - round : way;
};

interface Place { x: number; y: number }
export interface Area { left: number; top: number; width: number; height: number }

/** The edge of an area, as a line that begins top left and goes to the right. Both ways, for places on it */
class Edge {
  constructor(private readonly area: Area) {}

  get length(): number {
    return 2 * (this.area.width + this.area.height);
  }

  /** Seen from the middle of the area. 0 is up, and a quarter turn is right */
  towards(angle: number): number {
    const { width, height } = this.area;
    const [right, down] = [Math.sin(angle), -Math.cos(angle)];
    const reach = Math.min(width / 2 / Math.abs(right), height / 2 / Math.abs(down));
    const [x, y] = [width / 2 + right * reach, height / 2 + down * reach];
    if (width / 2 / Math.abs(right) < height / 2 / Math.abs(down)) return right > 0 ? width + y : 2 * width + 2 * height - y;
    return down < 0 ? x : 2 * width + height - x;
  }

  /** 0 to 3: top, right, bottom, left */
  side(at: number): number {
    const { width, height } = this.area;
    return [width, width + height, 2 * width + height, Infinity].findIndex((end) => at < end);
  }

  place(at: number): Place {
    const { left, top, width, height } = this.area;
    switch (this.side(at)) {
      case 0: return { x: left + at, y: top };
      case 1: return { x: left + width, y: top + at - width };
      case 2: return { x: left + 2 * width + height - at, y: top + height };
      default: return { x: left, y: top + this.length - at };
    }
  }

  onIt(at: number): number {
    return ((at % this.length) + this.length) % this.length;
  }

  /** Move places apart that are too close to each other, no farther than necessary */
  spread(wanted: readonly number[]): number[] {
    const places = [...wanted];
    const order = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b] || a - b);
    if (order.length < 2) return places;
    for (let round = 0; round < 60; round++) {
      let isDone = true;
      order.forEach((one, i) => {
        const next = order[(i + 1) % order.length];
        const gap = i + 1 < order.length ? places[next] - places[one] : places[next] + this.length - places[one];
        const missing = this.room(places[one], places[next]) - gap;
        if (missing < 0.5) return;
        isDone = false;
        places[one] -= missing / 2;
        places[next] += missing / 2;
      });
      if (isDone) break;
    }
    return places.map((at) => this.onIt(at));
  }

  private room(one: number, other: number): number {
    return this.side(this.onIt(one)) === this.side(this.onIt(other)) ? APART : 2 * APART;
  }
}

interface Mark {
  root: HTMLDivElement;
  box: HTMLDivElement;
  arrow: HTMLDivElement;
  lock: HTMLDivElement;
  distance: HTMLDivElement;
  /** Null for one that was no arrow until now: it need not glide */
  heading: { angle: number; at: number } | null;
}

export class EnemyMarks {
  private readonly screen: HTMLDivElement;
  private readonly region: HTMLDivElement;
  private readonly marks = new Map<HumonShip, Mark>();
  private lastEdge = '';

  constructor(parent: HTMLElement) {
    this.screen = this.part({ inset: '0', overflow: 'hidden', pointerEvents: 'none', zIndex: '5' }); // Under all else
    this.screen.className = 'enemy-marks';
    this.region = document.createElement('div');
    this.region.className = 'enemy-arrows';
    this.screen.appendChild(this.region);
    parent.appendChild(this.screen);
  }

  private part(style: Partial<CSSStyleDeclaration>): HTMLDivElement {
    const part = document.createElement('div');
    Object.assign(part.style, { position: 'absolute', boxSizing: 'border-box', ...style });
    return part;
  }

  private create(): Mark {
    const root = this.part({ left: '0', top: '0', width: `${WIDTH}px`, height: `${HEIGHT}px` });
    const box = this.part({ left: '4px', top: '1px', width: '28px', height: '28px', border: `1px solid ${COLOUR}` });
    const arrow = this.part({
      left: '6px', top: '3px', width: '24px', height: '24px', background: COLOUR,
      clipPath: 'polygon(50% 0, 88% 100%, 50% 76%, 12% 100%)',
    });
    const lock = this.part({ left: '10px', top: '7px', width: '16px', height: '16px', border: '2px solid #fff', transform: 'rotate(45deg)' });
    const distance = this.part({
      left: '0', top: '30px', width: '100%', color: COLOUR, fontFamily: 'monospace', fontSize: '12px', lineHeight: '14px',
      textAlign: 'center', textShadow: '0 0 3px #000, 0 0 3px #000',
    });
    for (const part of [box, arrow, lock, distance]) root.appendChild(part);
    this.screen.appendChild(root);
    return { root, box, arrow, lock, distance, heading: null };
  }

  update(sightings: readonly Sighting[], isLockedOn: (enemy: HumonShip) => boolean, playedSeconds: number): void {
    const screen = this.screen.getBoundingClientRect();
    const region = this.region.getBoundingClientRect();
    const edge = new Edge({
      left: region.left - screen.left + MIDDLE_X, top: region.top - screen.top + MIDDLE_Y,
      width: Math.max(1, region.width - WIDTH), height: Math.max(1, region.height - HEIGHT),
    });
    const isSameEdge = this.lastEdge === JSON.stringify(edge);
    this.lastEdge = JSON.stringify(edge);

    const present = new Set(sightings.map(({ enemy }) => enemy));
    for (const [enemy, { root }] of this.marks) {
      if (present.has(enemy)) continue;
      root.remove();
      this.marks.delete(enemy);
    }

    const arrows: { mark: Mark; angle: number }[] = [];
    const seen: Place[] = [];
    for (const sighting of sightings) {
      const mark = this.marks.get(sighting.enemy) ?? this.create();
      this.marks.set(sighting.enemy, mark);
      mark.distance.textContent = String(Math.round(sighting.distance));
      mark.lock.style.display = isLockedOn(sighting.enemy) ? 'block' : 'none';
      const isArrow = !sighting.inView && !(mark.root.className === 'enemy-mark' && Math.max(Math.abs(sighting.x), Math.abs(sighting.y)) < OUT_OF_VIEW);
      mark.root.className = isArrow ? 'enemy-arrow' : 'enemy-mark';
      mark.box.style.display = isArrow ? 'none' : 'block';
      mark.arrow.style.display = isArrow ? 'block' : 'none';
      if (isArrow) {
        arrows.push({ mark, angle: this.angleOf(sighting, mark, playedSeconds) });
      } else {
        mark.heading = null;
        const place = {
          x: clamp(((sighting.x + 1) / 2) * screen.width, MIDDLE_X, screen.width - MIDDLE_X),
          y: clamp(((1 - sighting.y) / 2) * screen.height, MIDDLE_Y, screen.height - HEIGHT + MIDDLE_Y),
        };
        seen.push(place);
        mark.distance.style.visibility = 'visible';
        this.put(mark, place);
      }
    }

    const places = edge.spread(arrows.map(({ angle }) => edge.towards(angle)));
    arrows.forEach(({ mark, angle }, i) => {
      const from = isSameEdge && mark.heading ? mark.heading.at : places[i];
      const most = GLIDE_SPEED * edge.length * playedSeconds;
      const at = edge.onIt(from + clamp(wayRound(from, places[i], edge.length), -most, most));
      mark.heading = { angle, at };
      mark.arrow.style.transform = `rotate(${angle}rad)`;
      const place = edge.place(at);
      const apart = mark.distance.style.visibility === 'hidden' ? CLEAR : 0;
      const isOver = seen.some(({ x, y }) => Math.abs(place.x - x) < WIDTH + apart && Math.abs(place.y - y) < HEIGHT + apart);
      mark.distance.style.visibility = isOver ? 'hidden' : 'visible';
      this.put(mark, place);
    });
  }

  /** Where the arrow points, clockwise from up */
  private angleOf({ right, up, distance }: Sighting, { heading }: Mark, playedSeconds: number): number {
    const isStraightBehind = Math.hypot(right, up) < STRAIGHT_BEHIND * distance;
    if (isStraightBehind) return heading?.angle ?? Math.PI / 2; // Any side is as good as the other
    const wanted = Math.atan2(right, up);
    if (!heading) return wanted;
    const most = TURN_SPEED * playedSeconds;
    return heading.angle + clamp(wayRound(heading.angle, wanted, FULL_TURN), -most, most);
  }

  private put({ root }: Mark, { x, y }: Place): void {
    root.style.transform = `translate(${(x - MIDDLE_X).toFixed(1)}px, ${(y - MIDDLE_Y).toFixed(1)}px)`;
  }

  /** Nothing is shown until the next update(). Then everything is at its place at once */
  clear(): void {
    for (const { root } of this.marks.values()) root.remove();
    this.marks.clear();
  }

  dispose(): void {
    this.screen.remove();
  }
}
