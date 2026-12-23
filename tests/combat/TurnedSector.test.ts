import { afterEach, describe, it, expect, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Constants } from '@/core/Constants';
import { ShipType, ViewMode } from '@/core/types';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

/** Where the player sees a node: x right, y up, negative z ahead */
function seenAt(node: TransformNode): Vector3 {
  node.computeWorldMatrix(true);
  return node.getAbsolutePosition().clone();
}

function expectClose(actual: Vector3, expected: Vector3): void {
  expect(actual.x).toBeCloseTo(expected.x, 4);
  expect(actual.y).toBeCloseTo(expected.y, 4);
  expect(actual.z).toBeCloseTo(expected.z, 4);
}

/** Always the same numbers for a seed (mulberry32) */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each([
  ['not turned', 0],
  ['turned by a quarter', Math.PI / 2],
  ['turned to the back', Math.PI],
])('Combat with the real classes, sector %s', (_, angle) => {
  function setUp() {
    const scene = createTestScene();
    const parts = createCombat(scene);
    parts.sector.applyJoystickInput(0, angle);
    return { scene, ...parts };
  }

  /** One enemy that neither moves nor shoots by itself */
  function setUpHeldEnemy(position: Vector3) {
    const parts = setUp();
    parts.combat.spawnEnemies([ShipType.Destroyer]);
    const enemy = parts.combat.activeEnemies[0];
    enemy.maneuver = () => false;
    placeAsSeen(parts.sector, enemy, position);
    return { ...parts, enemy };
  }

  it('a torpedo destroys an enemy straight ahead', () => {
    const { combat, ship, log } = setUpHeldEnemy(new Vector3(0, 0, -30));
    combat.fireZylonTorpedo(ship, 1, ViewMode.ForeView);
    for (let i = 0; i < 40; i++) combat.update(ship, 1, 1 / 60);
    expect(log).toContain('enemyDestroyed');
  });

  it('a torpedo destroys a station straight ahead', () => {
    const { combat, sector, ship, log } = setUp();
    combat.spawnStation();
    placeAsSeen(sector, combat.activeStation!, new Vector3(0, 0, -50));
    combat.fireZylonTorpedo(ship, 1, ViewMode.ForeView);
    for (let i = 0; i < 40; i++) combat.update(ship, 1, 1 / 60);
    expect(log).toContain('stationDestroyed');
  });

  it('new enemies appear ahead', () => {
    const { combat, sector } = setUp();
    combat.spawnEnemies(Array<ShipType>(20).fill(ShipType.Scout));
    for (const enemy of combat.activeEnemies) {
      const { x, y, z } = sector.toWorld(enemy.position);
      expect(Math.abs(x)).toBeLessThanOrEqual(10.001);
      expect(Math.abs(y)).toBeLessThanOrEqual(12.001);
      expect(z).toBeGreaterThanOrEqual(-90.001);
      expect(z).toBeLessThanOrEqual(-59.999);
    }
  });

  it('a new station is straight ahead', () => {
    const { combat, sector } = setUp();
    combat.spawnStation();
    expectClose(sector.toWorld(combat.activeStation!.position), new Vector3(0, 0, -50));
  });

  it('an enemy torpedo starts at the enemy', () => {
    const { scene, combat, ship, enemy } = setUpHeldEnemy(new Vector3(13, -26, -60));
    enemy.maneuver = () => true;
    combat.update(ship, 1, 1 / 60);
    // It has flown for one frame: x and y shrink by a thirteenth
    const torpedo = scene.getTransformNodeByName('Humon torpedo')!;
    expectClose(torpedo.position, new Vector3(12, -24, -60 + Constants.torpedoSpeed));
  });

  it('speed brings an enemy closer that flies no maneuver', () => {
    const { combat, ship, enemy } = setUpHeldEnemy(new Vector3(1, 2, -80));
    ship.currentSpeed = 5;
    for (let i = 0; i < 30; i++) combat.update(ship, 1, 1 / 60);
    expectClose(seenAt(enemy), new Vector3(1, 2, -50));
  });

  /** One scout seen far ahead on the right. With this randomness it flies 30 to the left and 7.5 closer in 150 frames */
  function setUpPredictableEnemy() {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const parts = setUp();
    parts.combat.spawnEnemies([ShipType.Scout]);
    const enemy = parts.combat.activeEnemies[0];
    placeAsSeen(parts.sector, enemy, new Vector3(5, 0, -75));
    return { ...parts, enemy };
  }

  it.each([[0, 0], [2, 9], [5, 22.5]])('a maneuver ends at the target chosen at its start, and the ship gains a part of its speed on it: %i', (speed, gained) => {
    const { combat, ship, enemy } = setUpPredictableEnemy();
    ship.currentSpeed = speed;
    // The first frame still moves it by speed, then chooses the target
    combat.update(ship, 1, 1 / 60);
    const start = seenAt(enemy);
    expectClose(start, new Vector3(5, 0, -75 + speed / 5));
    for (let i = 0; i < 150; i++) combat.update(ship, 1, 1 / 60);
    expectClose(seenAt(enemy), start.add(new Vector3(-30, 0, 7.5 + gained)));
  });

  it('a change of the speed counts at once, also during a maneuver', () => {
    const { combat, ship, enemy } = setUpPredictableEnemy();
    ship.currentSpeed = 0;
    for (let i = 0; i < 76; i++) combat.update(ship, 1, 1 / 60);
    const before = seenAt(enemy).z;
    ship.currentSpeed = 5;
    for (let i = 0; i < 75; i++) combat.update(ship, 1, 1 / 60);
    expect(seenAt(enemy).z - before).toBeCloseTo(3.75 + 75 * 0.15, 3);
  });

  /** Steps until an enemy that starts far ahead is within 25 */
  function stepsUntilNear(speed: number, seed: number): number {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
    const { combat, sector, ship } = setUp();
    combat.spawnEnemies([ShipType.Scout]);
    placeAsSeen(sector, combat.activeEnemies[0], new Vector3(0, 0, -90));
    ship.currentSpeed = speed;
    let steps = 0;
    while (seenAt(combat.activeEnemies[0]).z < -25 && steps < 5000) {
      combat.update(ship, 1, 1 / 60);
      steps += 1;
    }
    return steps;
  }

  it('flying at enemies helps: the faster, the sooner the ship is near them', () => {
    const mean = (speed: number) => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + stepsUntilNear(speed, seed) / 6, 0);
    const [still, slow, fast] = [0, 2, 9].map(mean);
    expect(slow).toBeLessThan(0.8 * still);
    expect(fast).toBeLessThan(0.4 * still);
  });

  it.each([1, 2, 3, 4])('and at full speed they give way before the ship runs into them, seed %i', (seed) => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
    const { combat, ship } = setUp();
    combat.spawnEnemies([ShipType.Scout]);
    ship.currentSpeed = 9;
    let ahead = 0;
    for (let i = 0; i < 3600; i++) {
      combat.update(ship, 1, 1 / 60);
      if (seenAt(combat.activeEnemies[0]).z < 0) ahead += 1;
    }
    expect(ahead).toBeGreaterThanOrEqual(3600 * 0.95);
  });

  it('nobody loses an enemy behind the ship by flying away', () => {
    const { combat, sector, ship, enemy } = setUpPredictableEnemy();
    placeAsSeen(sector, enemy, new Vector3(5, 0, 60));
    ship.currentSpeed = 9;
    for (let i = 0; i < 152; i++) combat.update(ship, 1, 1 / 60);
    expect(seenAt(enemy).z).toBeLessThan(60);
  });

  it('an enemy maneuvers and counts down to its first shot while it still grows', () => {
    const { scene, combat, ship, enemy } = setUpPredictableEnemy();
    enemy.cyclesUntilFireTorpedo = 60;
    for (let i = 0; i < 60; i++) combat.update(ship, 1, 1 / 60);
    expect(enemy.scaling.x).toBeCloseTo(0.7, 4);
    expect(seenAt(enemy).x).toBeLessThan(0);
    expect(scene.getTransformNodeByName('Humon torpedo')).toBeNull();
    combat.update(ship, 1, 1 / 60);
    expect(scene.getTransformNodeByName('Humon torpedo')).not.toBeNull();
    for (let i = 0; i < 29; i++) combat.update(ship, 1, 1 / 60);
    expect(enemy.scaling.x).toBeCloseTo(1, 4);
  });

  // Height is left out: as on iOS each maneuver changes it by -30 to 30 at random and nothing brings it back,
  // so within a minute about one enemy in six gets farther than 150 above or below
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('an enemy does not fly past for a minute at speed 2, seed %i', (seed) => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(seed));
    const { combat, ship } = setUp();
    combat.spawnEnemies([ShipType.Scout]);
    ship.currentSpeed = 2;
    const frames = 60 * 60;
    let ahead = 0;
    let farthest = 0;
    for (let i = 0; i < frames; i++) {
      combat.update(ship, 1, 1 / 60);
      const seen = seenAt(combat.activeEnemies[0]);
      if (seen.z < 0) ahead += 1;
      farthest = Math.max(farthest, Math.hypot(seen.x, seen.z));
    }
    expect(ahead).toBeGreaterThanOrEqual(frames * 0.95);
    expect(farthest).toBeLessThanOrEqual(150);
  });

  it('enemies turn their nose to the player and stay upright', () => {
    const { combat, sector, ship, enemy } = setUpHeldEnemy(Vector3.Zero());
    sector.applyJoystickInput(2.5, 0);
    placeAsSeen(sector, enemy, new Vector3(10, 5, -40));
    combat.update(ship, 1, 1 / 60);
    const toPlayer = seenAt(enemy).scale(-1).normalize();
    // The models have their nose at negative z
    expectClose(enemy.getDirection(new Vector3(0, 0, -1)), toPlayer);
    expect(enemy.getDirection(Vector3.Up()).y).toBeGreaterThan(0.9);
  });

  it('a turn of the ship does not change where a maneuver leads in the sector', () => {
    const { combat, sector, ship, enemy } = setUpPredictableEnemy();
    combat.update(ship, 1, 1 / 60);
    const target = sector.toLocal(seenAt(enemy).add(new Vector3(-30, 0, 7.5)));
    for (let i = 0; i < 75; i++) combat.update(ship, 1, 1 / 60);
    sector.applyJoystickInput(0.4, 0.9);
    for (let i = 0; i < 75; i++) combat.update(ship, 1, 1 / 60);
    expectClose(seenAt(enemy), sector.toWorld(target));
  });

  it('the nearest distance is the one the player sees, whichever enemy that is', () => {
    const { combat, sector } = setUpHeldEnemy(new Vector3(6, 0, -8));
    combat.spawnEnemies([ShipType.Scout, ShipType.Scout]);
    placeAsSeen(sector, combat.activeEnemies[1], new Vector3(3, 0, -4));
    placeAsSeen(sector, combat.activeEnemies[2], new Vector3(0, 0, 7));
    expect(combat.getNearestEnemyDistance()).toBeCloseTo(5, 4);
  });
});

describe('placeAsSeen', () => {
  it.each([
    ['not turned', 0, 0],
    ['turned by a quarter', 0, Math.PI / 2],
    ['turned to the back', 0, Math.PI],
    ['turned and tilted', 0.7, -1.2],
  ])('puts an object where the player sees it, sector %s', (_, xThrust, yThrust) => {
    const { combat, sector } = createCombat(createTestScene());
    combat.spawnEnemies([ShipType.Scout]);
    const enemy = combat.activeEnemies[0];
    sector.applyJoystickInput(xThrust, yThrust);

    placeAsSeen(sector, enemy, new Vector3(3, -4, -30));

    expectClose(seenAt(enemy), new Vector3(3, -4, -30));
  });
});

it('the station stays upright and keeps turning while the ship turns in two axes', () => {
  const { combat, sector, ship } = createCombat(createTestScene());
  combat.spawnStation();
  const station = combat.activeStation!;
  const axis = (local: Vector3) => {
    station.computeWorldMatrix(true);
    return station.getDirection(local);
  };
  const seconds = (count: number) => { for (let i = 0; i < count * 60; i++) combat.update(ship, 1, 1 / 60); };
  for (const [pitch, yaw] of [[0.5, 0], [0, 1], [-0.5, 0], [0, -1]]) {
    sector.applyJoystickInput(pitch, yaw);
    combat.update(ship, 1, 0);
    expectClose(axis(Vector3.Up()), Vector3.Up());
    const front = axis(Vector3.Forward());
    seconds(9);
    expectClose(axis(Vector3.Up()), Vector3.Up());
    // A tenth of a turn, as seen from the ship
    expect(Vector3.Dot(front, axis(Vector3.Forward()))).toBeCloseTo(Math.cos(Math.PI / 5), 4);
  }
});

it.each([[0.7, 0], [-1.2, 0.5], [2.5, 2]])('a new station is upright after a turn by %d and %d, and turns slowly around itself', (pitch, yaw) => {
  const { combat, sector, ship } = createCombat(createTestScene());
  sector.applyJoystickInput(pitch, yaw);
  combat.spawnStation();
  const station = combat.activeStation!;
  const axis = (local: Vector3) => {
    sector.node.computeWorldMatrix(true);
    station.computeWorldMatrix(true);
    return station.getDirection(local);
  };
  expectClose(axis(Vector3.Up()), Vector3.Up());
  const front = axis(Vector3.Forward());
  // A quarter of a turn in a quarter of 90 seconds
  for (let i = 0; i < (90 * 60) / 4; i++) combat.update(ship, 1, 1 / 60);
  expectClose(axis(Vector3.Up()), Vector3.Up());
  expect(Vector3.Dot(front, axis(Vector3.Forward()))).toBeCloseTo(0, 4);
});
