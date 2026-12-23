import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ShipType, ViewMode } from '@/core/types';
import { HumonShip } from '@/entities/HumonShip';
import { CameraRig } from '@/scene/CameraRig';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { sightings } from '@/scene/Sight';
import { EnemyMarks } from '@/ui/EnemyMarks';
import { FakeElement, stubBrowser } from '../helpers/dom';
import { createTestScene, placeAsSeen } from '../helpers/scene';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

/** NullEngine has a picture of 512 x 256. The screen here is ten times as large, so that rounding does not matter */
const SCREEN = { left: 0, top: 0, width: 5120, height: 2560 };
const REGION = { left: 500, top: 400, width: 4000, height: 1800 };

function setUp({ screen: screenArea, region: regionArea } = { screen: SCREEN, region: REGION }) {
  const scene = createTestScene();
  const sector = new SectorObjectsNode(scene);
  const rig = new CameraRig(scene, new TransformNode('ship', scene));
  const page = new FakeElement();
  const marks = new EnemyMarks(page.asHtml());
  const named = (name: string) => page.all().filter((e) => e.className === name);
  const [[screen], [region]] = [named('enemy-marks'), named('enemy-arrows')];
  Object.assign(screen, { getBoundingClientRect: () => screenArea });
  Object.assign(region, { getBoundingClientRect: () => regionArea });
  const enemies: HumonShip[] = [];
  return {
    sector, rig, marks, enemies, named,
    enemyAt(x: number, y: number, z: number) {
      const enemy = new HumonShip(scene, ShipType.Scout);
      enemy.parent = sector.node;
      placeAsSeen(sector, enemy, new Vector3(x, y, z));
      enemies.push(enemy);
      return enemy;
    },
    show: (seconds = 1, locked: HumonShip[] = []) =>
      marks.update(sightings(enemies, sector, rig.viewCamera), (enemy) => locked.includes(enemy), seconds),
  };
}

/** The middle of the symbol, the number, and where an arrow points: right and up */
function read(mark: FakeElement) {
  const [, x, y] = /translate\((.*)px, (.*)px\)/.exec(mark.style.transform)!.map(Number);
  const [, arrow, lock] = mark.children;
  const angle = Number(/rotate\((.*)rad\)/.exec(arrow.style.transform ?? '')?.[1]);
  return { x: x + 18, y: y + 15, angle, points: [Math.sin(angle), Math.cos(angle)].map((n) => Math.round(n) + 0), text: mark.visibleText().trim(), hasNumber: mark.children[3].style.visibility !== 'hidden', locked: lock.style.display !== 'none' };
}

describe('An enemy in the view', () => {
  it('has a mark where it is drawn, with its distance', () => {
    const { enemyAt, show, named } = setUp();
    enemyAt(0, 0, -50);
    enemyAt(20, 10, -50);
    show();
    const [middle, aside] = named('enemy-mark').map(read);
    expect(middle).toMatchObject({ x: 2560, y: 1280, text: '50', locked: false });
    // The camera sees 0.8 radians from top to bottom
    const pixels = 1280 / Math.tan(0.4) / 50;
    expect(aside.x).toBeCloseTo(2560 + 20 * pixels, 0);
    expect(aside.y).toBeCloseTo(1280 - 10 * pixels, 0);
    expect(aside.text).toBe('55');
    expect(named('enemy-arrow')).toEqual([]);
  });

  it('shows that a torpedo follows it', () => {
    const { enemyAt, show, named } = setUp();
    const enemies = [enemyAt(0, 0, -50), enemyAt(20, 0, -50)];
    show(1, [enemies[1]]);
    expect(named('enemy-mark').map((mark) => read(mark).locked)).toEqual([false, true]);
  });
});

describe('An enemy outside the view', () => {
  it.each<[string, [number, number, number], ViewMode, number[]]>([
    ['left', [-60, 0, -10], ViewMode.ForeView, [-1, 0]],
    ['right', [60, 0, -10], ViewMode.ForeView, [1, 0]],
    ['above', [0, 60, -10], ViewMode.ForeView, [0, 1]],
    ['below', [0, -60, -10], ViewMode.ForeView, [0, -1]],
    ['behind on the left', [-20, 0, 60], ViewMode.ForeView, [-1, 0]],
    ['straight behind', [0, 0, 60], ViewMode.ForeView, [1, 0]],
    ['left of the ship', [-60, 0, 0], ViewMode.AftView, [1, 0]],
    ['above, looking aft', [0, 60, 10], ViewMode.AftView, [0, 1]],
    ['ahead, looking aft', [0, 0, -60], ViewMode.AftView, [1, 0]],
  ])('%s has an arrow at that edge', (_, place, mode, points) => {
    const { enemyAt, show, named, rig } = setUp();
    rig.setMode(mode);
    enemyAt(...place);
    show();
    const arrow = read(named('enemy-arrow')[0]);
    expect(arrow.points).toEqual(points);
    const [x, y] = [[518, 2500, 4482][points[0] + 1], [2171, 1293, 415][points[1] + 1]];
    expect(arrow.x).toBeCloseTo(x, 0);
    expect(arrow.y).toBeCloseTo(y, 0);
    expect(named('enemy-mark')).toEqual([]);
  });

  it('comes into the view, if one turns as the arrow points', () => {
    for (const mode of [ViewMode.ForeView, ViewMode.AftView]) {
      for (let i = 0; i < 12; i++) {
        const { enemyAt, show, named, rig, sector } = setUp();
        rig.setMode(mode);
        sector.rotate(new Vector3(0.6, 0.8, 0), i);
        enemyAt(50 * Math.sin(i), 50 * Math.cos(i), i % 2 ? 40 : -5);
        show();
        let steps = 0;
        for (; steps < 300 && named('enemy-arrow').length > 0; steps++) {
          const [right, up] = read(named('enemy-arrow')[0]).points;
          // The view goes where the arrow points, so that the sector goes the other way
          sector.rotate(rig.viewCamera.getDirection(Vector3.Up()), 0.02 * right);
          sector.rotate(rig.viewCamera.getDirection(Vector3.Right()), -0.02 * up);
          show(1 / 60);
        }
        expect(steps).toBeLessThan(300);
      }
    }
  });

  it('changes its side without a jump when it crosses behind the ship', () => {
    const { enemyAt, show, named, sector } = setUp();
    const enemy = enemyAt(20, 0, 60);
    show();
    let before = read(named('enemy-arrow')[0]);
    for (let x = 20; x > -40; x -= 0.5) {
      placeAsSeen(sector, enemy, new Vector3(x, 0.1, 60));
      show(1 / 60);
      const now = read(named('enemy-arrow')[0]);
      expect(Math.cos(now.angle - before.angle)).toBeGreaterThan(Math.cos(10 / 60 + 0.001));
      expect(Math.hypot(now.x - before.x, now.y - before.y)).toBeLessThan((2 * (REGION.width + REGION.height)) / 60);
      before = now;
    }
    for (let i = 0; i < 200; i++) show(1 / 60);
    expect(read(named('enemy-arrow')[0]).points).toEqual([-1, 0]);
  });

  it('keeps its arrow or its mark while it wavers at the edge of the view', () => {
    const { enemyAt, show, named, sector } = setUp();
    const edge = 2 * Math.tan(0.4) * 50;
    const enemy = enemyAt(0.9 * edge, 0, -50);
    const kinds = new Set<string>();
    for (let i = 0; i < 20; i++) {
      placeAsSeen(sector, enemy, new Vector3((i % 2 ? 0.99 : 1.01) * edge, 0, -50));
      show(1 / 60);
      if (i > 0) kinds.add(named('enemy-mark').length ? 'mark' : 'arrow');
    }
    expect([...kinds]).toEqual(['mark']);
  });
});

describe('Several arrows', () => {
  it('do not lie over each other, not even seven in one direction', () => {
    const { enemyAt, show, named } = setUp();
    for (let i = 0; i < 7; i++) enemyAt(60, 0.1 * i, 0);
    show();
    const places = named('enemy-arrow').map(read);
    expect(places).toHaveLength(7);
    places.forEach((a, i) => {
      for (const b of places.slice(i + 1)) expect(Math.abs(a.x - b.x) >= 36 || Math.abs(a.y - b.y) >= 44).toBe(true);
    });
  });

  it.each([
    ['a phone on its side', { width: 667, height: 375 }, { left: 168, top: 66, width: 281, height: 271 }],
    ['a small phone upright', { width: 320, height: 568 }, { left: 8, top: 169, width: 304, height: 93 }],
    ['the smallest region there is', { width: 375, height: 553 }, { left: 136, top: 169, width: 231, height: 87.5 }],
  ])('have room on %s, wherever seven enemies are', (_, screen, region) => {
    const { enemyAt, show, named, enemies, sector } = setUp({ screen: { left: 0, top: 0, ...screen }, region });
    for (let i = 0; i < 7; i++) enemyAt(0, 0, 60);
    for (let round = 0; round < 300; round++) {
      // From all in one direction to all around
      enemies.forEach((enemy, i) => {
        const angle = round + (round % 6) * 0.2 * i;
        placeAsSeen(sector, enemy, new Vector3(60 * Math.sin(angle), 60 * Math.cos(angle), 5));
      });
      show(1);
      show(1);
      const places = named('enemy-arrow').map(read);
      expect(places).toHaveLength(7);
      places.forEach((a, i) => {
        for (const b of places.slice(i + 1)) expect([round, Math.abs(a.x - b.x) >= 35.5 || Math.abs(a.y - b.y) >= 43.5]).toEqual([round, true]);
      });
    }
  });

  it('go with their enemies, and all of them with clear()', () => {
    const { enemyAt, show, named, marks, enemies } = setUp();
    enemyAt(60, 0, 0);
    enemyAt(-60, 0, 0);
    show();
    enemies.shift();
    show();
    expect(named('enemy-arrow').map((arrow) => read(arrow).points)).toEqual([[-1, 0]]);
    marks.clear();
    expect(named('enemy-arrow')).toEqual([]);
  });
});

describe('An arrow over the mark of an enemy in the view', () => {
  /** An arrow at the left edge, and an enemy that is drawn so far to the right of it */
  function besideArrow() {
    const { enemyAt, show, named, sector } = setUp();
    const outside = enemyAt(-60, 0, 0);
    const enemy = enemyAt(0, 0, -50);
    const pixels = 1280 / Math.tan(0.4) / 50;
    const arrow = () => read(named('enemy-arrow')[0]);
    show();
    const { x, y } = arrow();
    return {
      named,
      bringIntoView() {
        placeAsSeen(sector, outside, new Vector3(0, 0, -50));
        show(1 / 60);
      },
      mark: () => read(named('enemy-mark')[0]),
      put(right: number) {
        placeAsSeen(sector, enemy, new Vector3((x + right - 2560) / pixels, (1280 - y) / pixels, -50));
        show(1 / 60);
        return arrow().hasNumber;
      },
    };
  }

  it('has no number, and gets it back beside it', () => {
    const { put, mark } = besideArrow();
    expect(put(100)).toBe(true);
    expect(put(20)).toBe(false);
    expect(mark().hasNumber).toBe(true);
    expect(put(100)).toBe(true);
  });

  it('has its number again when it becomes a mark', () => {
    const { put, named, bringIntoView } = besideArrow();
    expect(put(20)).toBe(false);
    bringIntoView();
    expect(named('enemy-arrow')).toEqual([]);
    expect(named('enemy-mark').map((mark) => read(mark).hasNumber)).toEqual([true, true]);
  });

  it('does not change to and fro while the enemy wavers', () => {
    const { put } = besideArrow();
    for (const [from, seen] of [[100, true], [20, false]] as const) {
      put(from);
      const kinds = new Set(Array.from({ length: 20 }, (_, i) => put(i % 2 ? 34 : 38)).slice(1));
      expect([seen, kinds.size]).toEqual([seen, 1]);
    }
  });
});
