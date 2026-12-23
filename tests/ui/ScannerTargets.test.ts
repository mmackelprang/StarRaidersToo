import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ShipType, ViewMode } from '@/core/types';
import { HumonShip } from '@/entities/HumonShip';
import { ZylonStation } from '@/entities/ZylonStation';
import { CameraRig } from '@/scene/CameraRig';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { ScannerDisplay, scannerTargets, type ScannerTarget } from '@/ui/ScannerDisplay';
import { FakeElement, stubBrowser } from '../helpers/dom';
import { createTestScene, placeAsSeen } from '../helpers/scene';

function setUp() {
  const scene = createTestScene();
  const sector = new SectorObjectsNode(scene);
  const rig = new CameraRig(scene, new TransformNode('ship', scene));
  return {
    sector,
    rig,
    /** An enemy where the player sees it now */
    enemyAt(x: number, y: number, z: number): HumonShip {
      const enemy = new HumonShip(scene, ShipType.Scout);
      enemy.parent = sector.node;
      placeAsSeen(sector, enemy, new Vector3(x, y, z));
      return enemy;
    },
    scan: (...enemies: HumonShip[]) => scannerTargets(enemies, null, sector, rig.viewCamera),
    /** With a starbase where the player sees it now */
    scanStation(x: number, y: number, z: number): ScannerTarget[] {
      const station = new ZylonStation(scene);
      station.parent = sector.node;
      placeAsSeen(sector, station, new Vector3(x, y, z));
      return scannerTargets([], station, sector, rig.viewCamera);
    },
  };
}

describe('scannerTargets', () => {
  it('says where the player sees an enemy, and whether it is on the screen', () => {
    const { enemyAt, scan } = setUp();
    const [ahead, behind] = scan(enemyAt(20, 0, -45), enemyAt(0, 0, 45));
    expect(ahead.worldX).toBeCloseTo(20, 4);
    expect(ahead.worldZ).toBeCloseTo(-45, 4);
    expect(ahead.isVisible).toBe(true);
    expect(behind.worldZ).toBeCloseTo(45, 4);
    expect(behind.isVisible).toBe(false);
  });

  it('knows a starbase from an enemy, and where it is after a turn', () => {
    const { sector, scan, scanStation, enemyAt } = setUp();
    sector.applyJoystickInput(0.3, 2);
    const [station, ...others] = scanStation(10, 0, -50);
    expect(others).toEqual([]);
    expect(station).toMatchObject({ isStarbase: true, isVisible: true });
    expect([station.worldX, station.worldZ].map(Math.round)).toEqual([10, -50]);
    expect(scan(enemyAt(0, 0, -45))[0].isStarbase).toBeFalsy();
  });

  it('follows turns at once, without a picture being drawn between', () => {
    const { sector, enemyAt, scan } = setUp();
    const enemy = enemyAt(0, 0, -45);
    expect(scan(enemy)[0].isVisible).toBe(true);
    sector.applyJoystickInput(0, Math.PI / 2); // To the right, so it is on the left now
    const [left] = scan(enemy);
    expect(left.worldX).toBeCloseTo(-45, 4);
    expect(left.worldZ).toBeCloseTo(0, 4);
    expect(left.isVisible).toBe(false);
    sector.applyJoystickInput(0, -Math.PI / 2);
    sector.applyJoystickInput(0.4, 0);
    expect(scan(enemy)[0].worldZ).toBeCloseTo(-45 * Math.cos(0.4), 4);
  });

  it('in the aft view the aft camera counts, and ahead stays ahead', () => {
    const { rig, enemyAt, scan } = setUp();
    const enemies = [enemyAt(20, 0, -45), enemyAt(-20, 0, 45)];
    rig.setMode(ViewMode.AftView);
    const targets = scan(...enemies);
    expect(targets.map((t) => t.isVisible)).toEqual([false, true]);
    expect(targets.map((t) => Math.round(t.worldZ))).toEqual([-45, 45]);
    rig.setMode(ViewMode.ForeView);
    expect(scan(...enemies).map((t) => t.isVisible)).toEqual([true, false]);
  });

  it.each([[5, true], [9, false]])('a ship %d degrees beyond the left edge, its wing 7 wide: visible %s', (beyond, visible) => {
    const { rig, enemyAt, scan } = setUp();
    const { fov } = rig.viewCamera; // Upright
    const edge = Math.atan(Math.tan(fov / 2) * rig.viewCamera.getEngine().getAspectRatio(rig.viewCamera));
    const angle = edge + (beyond * Math.PI) / 180;
    const enemy = enemyAt(-47 * Math.sin(angle), 0, -47 * Math.cos(angle));
    enemy.lookAtPlayer();
    expect(scan(enemy)[0].isVisible).toBe(visible);
  });
});

describe('ScannerDisplay', () => {
  type Dot = { x: number; y: number; colour: string };
  let dots: Dot[];
  /** The ends of the lines drawn, the beam last */
  let lines: [number, number][];
  let corners: [number, number][];
  let diamonds: { corners: [number, number][]; colour: string }[];

  beforeEach(() => {
    stubBrowser();
    dots = [];
    lines = [];
    corners = [];
    diamonds = [];
    let at = { x: 0, y: 0, r: 0 };
    const context = {
      fillStyle: '',
      clearRect() { dots = []; lines = []; },
      beginPath() { at = { x: 0, y: 0, r: 99 }; corners = []; }, stroke() {},
      moveTo(x: number, y: number) { corners.push([x, y]); },
      lineTo(x: number, y: number) { lines.push([x, y]); corners.push([x, y]); },
      arc(x: number, y: number, r: number) { at = { x, y, r }; },
      fill() { if (corners.length === 4) diamonds.push({ corners, colour: context.fillStyle }); if (at.r < 10) dots.push({ x: at.x, y: at.y, colour: context.fillStyle }); },
    };
    vi.spyOn(FakeElement.prototype, 'getContext').mockReturnValue(context);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const target = (worldX: number, worldZ: number, isVisible = false): ScannerTarget => ({ worldX, worldZ, isVisible });
  const CENTRE = 60;
  const RADIUS = 55;

  function show(...targets: ScannerTarget[]): ScannerDisplay {
    const scanner = new ScannerDisplay(new FakeElement().asHtml());
    scanner.setVisible(true);
    scanner.updateTargets(targets);
    scanner.render(0);
    return scanner;
  }

  it('ahead is up, right is right, red is on the screen and yellow is not', () => {
    show(target(0, -45, true), target(50, 0), target(0, 45));
    expect(dots).toEqual([
      { x: CENTRE, y: CENTRE - RADIUS / 2, colour: '#ff3333' },
      { x: CENTRE + RADIUS / 2, y: CENTRE, colour: '#ffff00' },
      { x: CENTRE, y: CENTRE + RADIUS / 2, colour: '#ffff00' },
    ]);
  });

  it('a starbase is a blue diamond, larger than the dot of an enemy, and on the rim when it is out of range', () => {
    show({ ...target(0, -45, true), isStarbase: true }, target(50, 0));
    const y = CENTRE - RADIUS / 2;
    expect(diamonds).toEqual([{ corners: [[CENTRE, y - 5], [CENTRE + 5, y], [CENTRE, y + 5], [CENTRE - 5, y]], colour: '#3399ff' }]);
    expect(dots).toHaveLength(1);
    diamonds = [];
    show({ ...target(0, -500), isStarbase: true });
    expect(diamonds[0].corners[1][1]).toBeCloseTo(CENTRE - RADIUS);
  });

  it('an enemy out of range is on the rim, in its direction', () => {
    show(target(0, -200), target(300, 270));
    expect(dots[0].x).toBeCloseTo(CENTRE);
    expect(dots[0].y).toBeCloseTo(CENTRE - RADIUS);
    expect(dots[1].x).toBeCloseTo(CENTRE + RADIUS * Math.SQRT1_2);
    expect(dots[1].y).toBeCloseTo(CENTRE + RADIUS * Math.SQRT1_2);
  });

  it('the beam goes round in 1.5 seconds, and stands still without time', () => {
    const scanner = show();
    const start = lines.at(-1)!;
    scanner.render(0);
    expect(lines.at(-1)).toEqual(start);
    scanner.render(0.75);
    expect(lines.at(-1)![0]).toBeCloseTo(2 * CENTRE - start[0]);
    scanner.render(0.75);
    expect(lines.at(-1)![0]).toBeCloseTo(start[0]);
    expect(lines.at(-1)![1]).toBeCloseTo(start[1]);
  });

  it('forgets its targets when it is hidden', () => {
    const scanner = show(target(0, -45));
    scanner.setVisible(false);
    scanner.setVisible(true);
    scanner.render(0);
    expect(dots).toEqual([]);
  });
});
