import { describe, it, expect, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DamageAmount, ShipType } from '@/core/types';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

/** `hits` enemies ahead that have each fired once, so that all their torpedoes arrive in the same frame */
function underFire({ hits = 1, difficulty = 1, strength = 100, shieldsUp = true }) {
  const parts = createCombat(createTestScene());
  const { combat, sector, ship } = parts;
  ship.shieldsAreUp = shieldsUp;
  ship.shieldStrength = strength;
  const volley = () => {
    for (const enemy of combat.activeEnemies) {
      let loaded = true;
      enemy.maneuver = () => {
        const fires = loaded;
        loaded = false;
        return fires;
      };
      placeAsSeen(sector, enemy, new Vector3(0, 0, -30));
    }
    for (let i = 0; i < 100; i++) combat.update(ship, difficulty, 1 / 60);
  };
  combat.spawnEnemies(Array.from({ length: hits }, () => ShipType.Scout));
  volley();
  return { ...parts, volley };
}

describe('A hit on the shields', () => {
  it.each([
    { difficulty: 1, strength: 95, energy: 10000 },
    { difficulty: 3, strength: 85, energy: 9985 },
  ])('costs strength, and energy above difficulty 1: $difficulty', ({ difficulty, strength, energy }) => {
    const { ship, log } = underFire({ difficulty });
    expect(log).toEqual(['shieldHit']);
    expect(ship.shieldStrength).toBe(strength);
    expect(ship.energyStore).toBe(energy);
    expect(ship.shieldsAreUp).toBe(true);
  });

  it('destroys them at strength 0, but not the ship', () => {
    const { ship, log } = underFire({ difficulty: 5, strength: 25 });
    expect(ship.shieldStrength).toBe(0);
    expect(ship.shieldsAreUp).toBe(false);
    expect(ship.shipSystems.shieldIntegrity).toBe(DamageAmount.Destroyed);
    expect(log).toEqual(['shieldHit', 'shieldsFailed']);
  });
});

describe('The energy that a hit costs', () => {
  it('goes the one way that energy is spent', () => {
    const { ship, volley } = underFire({ difficulty: 3 });
    const before = ship.energyStore;
    const useEnergy = vi.spyOn(ship, 'useEnergy');
    volley();
    expect(useEnergy.mock.calls).toEqual([[15]]);
    expect(ship.energyStore).toBe(before - 15);
  });
});

describe('A hit without shields', () => {
  it('destroys the ship', () => {
    expect(underFire({ shieldsUp: false }).log).toEqual(['playerDestroyed']);
  });

  it('destroys it in the frame in which the shields failed too', () => {
    const { log } = underFire({ hits: 2, difficulty: 5, strength: 25 });
    expect(log).toEqual(['shieldHit', 'shieldsFailed', 'playerDestroyed']);
  });

  it('destroys it later too', () => {
    const { log, volley } = underFire({ difficulty: 5, strength: 25 });
    volley();
    expect(log).toEqual(['shieldHit', 'shieldsFailed', 'playerDestroyed']);
  });
});
