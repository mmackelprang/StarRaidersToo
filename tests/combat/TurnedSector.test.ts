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

  it('speed brings an enemy closer', () => {
    const { combat, ship, enemy } = setUpHeldEnemy(new Vector3(1, 2, -80));
    ship.currentSpeed = 5;
    for (let i = 0; i < 30; i++) combat.update(ship, 1, 1 / 60);
    expectClose(seenAt(enemy), new Vector3(1, 2, -50));
  });

  it('a zig-zag does not undo what speed moved', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const fly = (speed: number) => {
      const { combat, sector, ship } = setUp();
      combat.spawnEnemies([ShipType.Scout]);
      placeAsSeen(sector, combat.activeEnemies[0], new Vector3(5, 0, -75));
      ship.currentSpeed = speed;
      for (let i = 0; i < 150; i++) combat.update(ship, 1, 1 / 60);
      return seenAt(combat.activeEnemies[0]);
    };
    // 150 frames, a fifth of the speed in each
    expectClose(fly(1), fly(0).add(new Vector3(0, 0, 30)));
  });

  it('a far enemy on the right flies left and closer, as the player sees it', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const { combat, sector, ship } = setUp();
    combat.spawnEnemies([ShipType.Scout]);
    const enemy = combat.activeEnemies[0];
    placeAsSeen(sector, enemy, new Vector3(5, 0, -75));
    // 90 frames to appear, 1 to choose the target, 150 to fly there
    for (let i = 0; i < 241; i++) combat.update(ship, 1, 1 / 60);
    expectClose(seenAt(enemy), new Vector3(-25, 0, -67.5));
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

  it('the nearest distance is the one the player sees', () => {
    const { combat } = setUpHeldEnemy(new Vector3(3, 0, -4));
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
