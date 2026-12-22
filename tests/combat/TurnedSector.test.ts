import { describe, it, expect } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShipType, ViewMode } from '@/core/types';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

describe('Combat with the real classes', () => {
  it('a torpedo destroys an enemy straight ahead', () => {
    const { combat, sector, ship, log } = createCombat(createTestScene());
    combat.spawnEnemies([ShipType.Destroyer]);
    const enemy = combat.activeEnemies[0];
    enemy.maneuver = () => false;
    placeAsSeen(sector, enemy, new Vector3(0, 0, -30));
    combat.fireZylonTorpedo(ship, 1, ViewMode.ForeView);
    for (let i = 0; i < 40; i++) combat.update(ship, 1, 1 / 60);
    expect(log).toContain('enemyDestroyed');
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

    enemy.computeWorldMatrix(true);
    const seen = enemy.getAbsolutePosition();
    expect(seen.x).toBeCloseTo(3, 4);
    expect(seen.y).toBeCloseTo(-4, 4);
    expect(seen.z).toBeCloseTo(-30, 4);
  });
});
