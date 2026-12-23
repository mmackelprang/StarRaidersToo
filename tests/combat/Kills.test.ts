import { describe, it, expect } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShipType, ViewMode } from '@/core/types';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

function setUp() {
  const scene = createTestScene();
  const parts = createCombat(scene);
  const { combat, sector, ship } = parts;
  return {
    ...parts,
    /** Enemies that neither move nor shoot by themselves, placed as the player sees them */
    holdEnemies(...positions: Vector3[]) {
      combat.spawnEnemies(positions.map(() => ShipType.Scout));
      combat.setEnemyCount(positions.length);
      combat.activeEnemies.forEach((enemy, i) => {
        enemy.maneuver = () => false;
        placeAsSeen(sector, enemy, positions[i]);
      });
    },
    fire(viewMode = ViewMode.ForeView) {
      expect(combat.fireZylonTorpedo(ship, 1, viewMode)).toBe(true);
    },
    update(frames: number) {
      for (let i = 0; i < frames; i++) combat.update(ship, 1, 1 / 60);
    },
    /** Of the player, in world space */
    torpedoes: () => scene.transformNodes.filter((node) => node.name === 'torpedo'),
  };
}

describe('Torpedoes', () => {
  it('fly backwards in the aft view, at the speed of the others', () => {
    const { fire, update, torpedoes } = setUp();
    fire(ViewMode.AftView);
    update(1);
    expect(torpedoes()[0].position.z).toBeCloseTo(95 / 60, 6);
  });

  it('hit an enemy behind', () => {
    const { holdEnemies, fire, update, log } = setUp();
    holdEnemies(new Vector3(0, 2, 40));
    fire(ViewMode.AftView);
    update(40);
    expect(log).toEqual(['enemyDestroyed', 'sectorCleared']);
  });
});

describe('Two torpedoes in the same frame', () => {
  it('destroy one enemy once, and the second flies on', () => {
    const { holdEnemies, fire, update, torpedoes, log } = setUp();
    holdEnemies(new Vector3(0, 0, -30), new Vector3(60, 0, -30));
    fire();
    fire();
    update(40);
    expect(log).toEqual(['enemyDestroyed']);
    expect(torpedoes()).toHaveLength(1);
    const before = torpedoes()[0].position.z;
    update(1);
    expect(torpedoes()[0].position.z).toBeLessThan(before);
  });

  it('destroy two enemies that are close together', () => {
    const { combat, holdEnemies, fire, update, torpedoes, log } = setUp();
    holdEnemies(new Vector3(0, 0, -30), new Vector3(0, 0, -30));
    fire();
    fire();
    update(40);
    expect(log).toEqual(['enemyDestroyed', 'enemyDestroyed', 'sectorCleared']);
    expect(combat.enemyCount).toBe(0);
    expect(torpedoes()).toHaveLength(0);
  });

  it('destroy the station once, and the second flies on', () => {
    const { combat, fire, update, torpedoes, log } = setUp();
    combat.spawnStation();
    fire();
    fire();
    update(40);
    expect(log).toEqual(['stationDestroyed']);
    expect(torpedoes()).toHaveLength(1);
  });
});

describe('A cleared sector', () => {
  it('is reported once', () => {
    const { holdEnemies, fire, update, log } = setUp();
    holdEnemies(new Vector3(0, 0, -30));
    fire();
    update(40);
    update(100);
    expect(log.filter((entry) => entry === 'sectorCleared')).toHaveLength(1);
  });

  it('is reported again for the next sector', () => {
    const { combat, holdEnemies, fire, update, log } = setUp();
    for (let i = 0; i < 2; i++) {
      combat.clearSector();
      holdEnemies(new Vector3(0, 0, -30));
      fire();
      update(40);
    }
    expect(log).toEqual(['enemyDestroyed', 'sectorCleared', 'enemyDestroyed', 'sectorCleared']);
  });
});
