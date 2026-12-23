/**
 * The galactic map in 3D. Ported from GalaxyMapDisplay.swift, GalaxyBlip.swift, mapPan(), mapZoom() and mapTap().
 *
 * It lives only while it is open: GalacticMapOverlay makes one and disposes it. A picture on a canvas of its own,
 * so nothing of it gets into the scene of the game. GalaxyDisc.ts has the geometry.
 */

import type { Raid } from '@/galaxy/FleetRaids';
import type { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { SectorGridType } from '@/core/types';
import {
  createProjection, sectorCorners, sectorPlace, type DiscView, type Place, type ScreenPlace, type ScreenSize,
} from '@/ui/GalaxyDisc';
import { MAP_COLOURS } from '@/ui/mapColours';

/** iOS: fadedMapTransparency, for the quadrants that are not chosen */
const FADED = 0.03;
/** For the ring of a raid, as on the flat map: a threat must not vanish because another quadrant is chosen */
const FADED_RING = 0.25;
/** Seconds that each of the two colours of a blip lasts. iOS: highlightNodeWithDurarion() */
const ENEMY_PULSE = 1;
const STARBASE_PULSE = 0.2;
const SECONDS_PER_TURN = 4;
const RING_DASHES = 8;
const ZOOM = { min: 0.75, max: 1.2 };
const TILT = { min: -0.4, max: 0.2 };
/** iOS: a degree for each point on the screen */
const RADIANS_PER_PIXEL = Math.PI / 180;
const ZOOM_PER_WHEEL = 0.001;
/** A finger that moved less than this only tapped */
const TAP_PIXELS = 8;
/** How far from the middle of a sector a finger beside the map may be */
const REACH_PIXELS = 24;
/** The same for an enemy or a starbase, which are small on a phone */
const BLIP_REACH_PIXELS = 12;

const SECTORS = Array.from({ length: 128 }, (_, sector) => sector);
/** The sides of a sector, by the bits of sectorCorners(), clockwise from outside, and how bright each is */
const SIDES = [
  { name: 'top', corners: [4, 6, 7, 5], light: 1 },
  { name: 'bottom', corners: [0, 1, 3, 2], light: 0.4 },
  { name: 'outside', corners: [1, 5, 7, 3], light: 0.7 },
  { name: 'inside', corners: [0, 2, 6, 4], light: 0.7 },
  { name: 'first column', corners: [0, 4, 5, 1], light: 0.5 },
  { name: 'last column', corners: [2, 3, 7, 6], light: 0.5 },
];
const CORNERS = SECTORS.map(sectorCorners);
const MIDDLES = SECTORS.map(sectorPlace);

/** The spiral in the middle, only to look at */
const STARS: Place[] = Array.from({ length: 160 }, (_, i) => {
  const radius = 0.15 + (i / 160) * 3;
  const angle = (i % 2) * Math.PI + radius * 1.5 + 0.5 * Math.sin(i * 7.3);
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle), z: 0.12 * Math.sin(i * 3.7) };
});

/** The sides of a sector that the camera sees. Their corners go round clockwise on the screen, where y grows downwards */
export const visibleSides = (corners: ScreenPlace[]) => SIDES.filter(({ corners: side }) => {
  const [a, b, c] = side.map((i) => corners[i]);
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
});

/** Is a point within the corners of a side, which go round clockwise? */
const isInside = (x: number, y: number, corners: ScreenPlace[]) => corners.every(([ax, ay], i) => {
  const [bx, by] = corners[(i + 1) % corners.length];
  return (bx - ax) * (y - ay) - (by - ay) * (x - ax) >= 0;
});

const blipRadius = ([, , scale]: ScreenPlace) => Math.max(4, scale * 0.17);

const clamp = (value: number, { min, max }: { min: number; max: number }) => Math.max(min, Math.min(max, value));
const isBetween = (value: number, { min, max }: { min: number; max: number }) => value >= min && value <= max;

export interface Map3DCallbacks {
  /** False while the game is paused or over */
  mayChoose(): boolean;
  onSectorSelected(sector: number): void;
}

interface Finger {
  x: number;
  y: number;
}

export class GalacticMap3D {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly listeners = new AbortController();
  private galaxy: GalaxyMapModel | null = null;
  private ship = -1;
  private target = -1;
  private raids: readonly Raid[] = [];
  private available = { min: 0, max: 127 };
  private seconds = 0;

  private readonly fingers = new Map<number, Finger>();
  /** Pixels that the fingers moved since the first came down. Infinite after a second one */
  private moved = 0;

  /** `view` belongs to the caller and changes with every turn, so that the next map opens as this one was left */
  constructor(parent: HTMLElement, private readonly view: DiscView, private readonly callbacks: Map3DCallbacks) {
    this.canvas = document.createElement('canvas');
    // Not part of the layout, or its own size would keep the space from getting smaller
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;cursor:grab;touch-action:none;';
    this.ctx = this.canvas.getContext('2d')!;
    parent.appendChild(this.canvas);

    const { signal } = this.listeners;
    this.canvas.addEventListener('pointerdown', (e) => this.onDown(e), { signal });
    this.canvas.addEventListener('pointermove', (e) => this.onMove(e), { signal });
    this.canvas.addEventListener('pointerup', (e) => this.onUp(e), { signal });
    for (const type of ['pointercancel', 'lostpointercapture'] as const) {
      this.canvas.addEventListener(type, (e) => this.fingers.delete(e.pointerId), { signal });
    }
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.callbacks.mayChoose()) this.zoomBy(1 - e.deltaY * ZOOM_PER_WHEEL);
    }, { signal, passive: false });
  }

  /** `available` are the sectors of the chosen quadrant */
  update(
    galaxy: GalaxyMapModel, ship: number, target: number, available: { min: number; max: number }, raids: readonly Raid[],
  ): void {
    this.galaxy = galaxy;
    this.ship = ship;
    this.target = target;
    this.available = available;
    this.raids = raids;
  }

  // --- Fingers and mouse ---

  private onDown(e: PointerEvent): void {
    if (e.button > 0 || !this.callbacks.mayChoose()) return;
    // The first on the screen: any other is gone, whether the browser told or not, as when the tab was hidden
    if (e.isPrimary) this.fingers.clear();
    this.canvas.setPointerCapture(e.pointerId);
    this.moved = this.fingers.size === 0 ? 0 : Infinity;
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }

  private onMove(e: PointerEvent): void {
    const finger = this.fingers.get(e.pointerId);
    if (!finger || !this.callbacks.mayChoose()) return;
    const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y];
    const before = this.spread();
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.fingers.size === 1) {
      this.moved += Math.hypot(dx, dy);
      this.view.turn += dx * RADIANS_PER_PIXEL;
      this.view.tilt = clamp(this.view.tilt + dy * RADIANS_PER_PIXEL, TILT);
    } else if (before > 0) {
      this.zoomBy(this.spread() / before);
    }
  }

  private onUp(e: PointerEvent): void {
    if (!this.fingers.delete(e.pointerId) || this.fingers.size > 0) return;
    if (this.moved < TAP_PIXELS && this.callbacks.mayChoose()) this.choose(e);
  }

  /** Distance of the first two fingers */
  private spread(): number {
    const [a, b] = this.fingers.values();
    return b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }

  private zoomBy(factor: number): void {
    this.view.zoom = clamp(this.view.zoom * factor, ZOOM);
  }

  /** What the player sees there: an enemy or a starbase, or else the sector in front, or else the nearest */
  private choose({ clientX, clientY }: PointerEvent): void {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    const project = createProjection(this.view, { width, height });
    const [x, y] = [clientX - left, clientY - top];
    const available = this.fromBackToFront(project).filter((sector) => isBetween(sector, this.available));

    const nearest = (sectors: number[], reach: (place: ScreenPlace) => number): number | undefined => {
      let best: { sector: number; distance: number } | undefined;
      for (const sector of sectors) {
        const place = project(MIDDLES[sector]);
        const distance = Math.hypot(place[0] - x, place[1] - y);
        if (distance <= reach(place) && distance < (best?.distance ?? Infinity)) best = { sector, distance };
      }
      return best?.sector;
    };
    const isOn = (sector: number) => {
      const corners = CORNERS[sector].map(project);
      return visibleSides(corners).some(({ corners: side }) => isInside(x, y, side.map((i) => corners[i])));
    };
    const sector = nearest(available.filter((s) => this.galaxy?.map[s].sectorType !== SectorGridType.Empty),
      (place) => Math.max(BLIP_REACH_PIXELS, blipRadius(place)))
      ?? available.filter(isOn).at(-1)
      ?? nearest(available, () => REACH_PIXELS);
    if (sector !== undefined) this.callbacks.onSectorSelected(sector);
  }

  /** In the order in which they are drawn. Ship and target come last, or the front would hide what is behind it */
  private fromBackToFront(project: (place: Place) => ScreenPlace): number[] {
    const isMarked = (sector: number) => sector === this.ship || sector === this.target;
    const scale = MIDDLES.map((middle) => project(middle)[2]); // Larger the nearer it is
    return [
      ...SECTORS.filter((sector) => !isMarked(sector)).sort((a, b) => scale[a] - scale[b]),
      ...new Set([this.ship, this.target].filter((sector) => CORNERS[sector])), // Once if they are the same
    ];
  }

  // --- Picture ---

  /** Once in every frame while it is open */
  render(playedSeconds: number): void {
    this.seconds += playedSeconds;
    const { ctx } = this;
    const size = this.fitCanvas();
    ctx.clearRect(0, 0, size.width, size.height);
    if (!this.galaxy) return;

    const project = createProjection(this.view, size);
    ctx.lineJoin = 'round';
    ctx.fillStyle = '#7f9fdf';
    for (const star of STARS) {
      const [x, y, scale] = project(star);
      ctx.fillRect(x, y, scale * 0.03, scale * 0.03);
    }

    const sectors = this.fromBackToFront(project);
    for (const sector of sectors) this.drawSector(sector, CORNERS[sector].map(project));
    // Rings and blips over all sectors, or the front would hide what is behind it. No ring may cut through the blip of a neighbour
    for (const { fleet, starbase, stepsLeft } of this.raids) {
      for (const sector of [fleet, starbase]) this.drawRing(sector, project(MIDDLES[sector]), stepsLeft !== null);
    }
    for (const sector of sectors) this.drawBlip(sector, project(MIDDLES[sector]));
    ctx.globalAlpha = 1;
  }

  /** The canvas follows the space it has, for example when a phone is turned. Returns its size in CSS pixels */
  private fitCanvas(): ScreenSize {
    const { width, height } = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    const [w, h] = [Math.round(width * ratio), Math.round(height * ratio)];
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return { width, height };
  }

  private drawSector(sector: number, corners: ScreenPlace[]): void {
    const { ctx } = this;
    const isTarget = sector === this.target;
    const isShip = sector === this.ship;
    ctx.globalAlpha = isBetween(sector, this.available) ? 1 : FADED;
    ctx.strokeStyle = isTarget ? '#f00' : isShip ? '#fff' : '#080';
    ctx.lineWidth = isTarget || isShip ? 1.5 : 0.75;
    for (const { corners: side, light } of visibleSides(corners)) {
      ctx.beginPath();
      for (const i of side) ctx.lineTo(corners[i][0], corners[i][1]);
      ctx.closePath();
      ctx.fillStyle = `rgba(0, ${Math.round(70 * light)}, 0, 0.45)`;
      ctx.fill();
      if (isTarget || isShip) {
        ctx.fillStyle = isTarget ? MAP_COLOURS.target : MAP_COLOURS.ship;
        ctx.fill();
        ctx.fill(); // Twice as strong as on the flat map, because others shine through
      }
      ctx.stroke();
    }
  }

  /** In the colour of the flat map, with an edge that pulses as on iOS */
  private drawBlip(sector: number, place: ScreenPlace): void {
    const [x, y] = place;
    const type = this.galaxy!.map[sector].sectorType;
    if (type === SectorGridType.Empty) return;
    const isStarbase = type === SectorGridType.Starbase;
    const { ctx } = this;
    const points = isStarbase ? 8 : 4;
    const radius = blipRadius(place);
    const turn = (this.seconds / SECONDS_PER_TURN) * 2 * Math.PI;

    ctx.globalAlpha = isBetween(sector, this.available) ? 1 : FADED;
    ctx.beginPath();
    for (let i = 0; i < points; i++) {
      const reach = isStarbase && i % 2 === 1 ? radius * 0.4 : radius;
      const angle = turn + (i * 2 * Math.PI) / points;
      ctx.lineTo(x + reach * Math.cos(angle), y + reach * Math.sin(angle));
    }
    ctx.closePath();
    ctx.fillStyle = isStarbase ? MAP_COLOURS.starbase : MAP_COLOURS.enemy;
    ctx.fill();
    if (Math.floor(this.seconds / (isStarbase ? STARBASE_PULSE : ENEMY_PULSE)) % 2 === 0) {
      ctx.strokeStyle = isStarbase ? '#fff' : '#ff0';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  /** Around the blip of a raiding fleet or its starbase. It stands still, unlike the blip */
  private drawRing(sector: number, place: ScreenPlace, isAttack: boolean): void {
    const { ctx } = this;
    const radius = blipRadius(place) * 1.3 + 3;
    ctx.globalAlpha = isBetween(sector, this.available) ? 1 : FADED_RING;
    const width = isAttack ? 3 : 1.5;
    ctx.beginPath();
    ctx.arc(place[0], place[1], radius, 0, 2 * Math.PI);
    // A dark edge, or the thin one would be lost on the white of the ship
    ctx.strokeStyle = '#000';
    ctx.lineWidth = width + 2;
    ctx.stroke();
    if (!isAttack) ctx.setLineDash([(Math.PI * radius) / RING_DASHES]); // As long as the gaps
    ctx.strokeStyle = MAP_COLOURS.raid;
    ctx.lineWidth = width;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  dispose(): void {
    this.listeners.abort();
    this.fingers.clear();
    this.canvas.remove();
  }
}
