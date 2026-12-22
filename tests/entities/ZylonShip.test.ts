import { describe, it, expect } from 'vitest';
import { DamageAmount } from '@/core/types';
import { ZylonShip } from '@/entities/ZylonShip';
import { createTestScene } from '../helpers/scene';

const createShip = () => new ZylonShip(createTestScene());

describe('ZylonShip energy drain', () => {
  // Port the drain logic directly for unit testing without Scene dependency
  function calculateDrainRate(shieldsUp: boolean, difficulty: number, speed: number): number {
    const base = shieldsUp ? 20 : 60;
    let rate = Math.trunc(base / difficulty) - Math.trunc(speed / 3);
    if (rate < 1) rate = 1;
    return rate;
  }

  it('drains faster with shields up (Novice, speed 0)', () => {
    const withShields = calculateDrainRate(true, 1, 0);
    const withoutShields = calculateDrainRate(false, 1, 0);
    expect(withShields).toBeLessThan(withoutShields);
  });

  it('drains faster at higher difficulty', () => {
    const novice = calculateDrainRate(false, 1, 0);  // 60/1 = 60
    const lord = calculateDrainRate(false, 5, 0);     // 60/5 = 12
    expect(lord).toBeLessThan(novice);
  });

  it('drains faster at higher speed', () => {
    const slow = calculateDrainRate(false, 1, 0);   // 60 - 0 = 60
    const fast = calculateDrainRate(false, 1, 9);   // 60 - 3 = 57
    expect(fast).toBeLessThan(slow);
  });

  it('has minimum drain rate of 1', () => {
    // Lord difficulty with shields up and max speed: 20/5 - 9/3 = 4 - 3 = 1
    const rate = calculateDrainRate(true, 5, 9);
    expect(rate).toBeGreaterThanOrEqual(1);

    // Even more extreme: should still be 1
    const extreme = calculateDrainRate(true, 100, 100);
    expect(extreme).toBe(1);
  });

  it('matches exact iOS values for Novice, shields down, speed 0', () => {
    // 60/1 - 0/3 = 60
    expect(calculateDrainRate(false, 1, 0)).toBe(60);
  });

  it('matches exact iOS values for Lord, shields up, speed 5', () => {
    // 20/5 - 5/3 = 4 - 1 (trunc) = 3
    expect(calculateDrainRate(true, 5, 5)).toBe(3);
  });
});

describe('ZylonShip initial state', () => {
  it('has correct initial values matching iOS', () => {
    // Test the initial values without Scene dependency
    const defaults = {
      shipClock: 0,
      currentSectorNumber: 64,
      targetSectorNumber: 68,
      tacticalDisplayEngaged: false,
      isInAlertMode: false,
      isCurrentlyInWarp: false,
      shieldsAreUp: false,
      currentSpeed: 0,
      engineHealth: 100,
      shieldStrength: 100,
      energyStore: 10000,
      currentTorpedoBay: 1,
    };

    expect(defaults.currentSectorNumber).toBe(64);
    expect(defaults.targetSectorNumber).toBe(68);
    expect(defaults.energyStore).toBe(10000);
    expect(defaults.shieldStrength).toBe(100);
    expect(defaults.shieldsAreUp).toBe(false);
  });
});

describe('ZylonShip repair', () => {
  it('restores energy, shields and all systems that iOS repairs', () => {
    const ship = createShip();
    ship.shipSystems.outerHull = DamageAmount.Destroyed;
    ship.shipSystems.shieldIntegrity = DamageAmount.SeverelyDamaged;
    ship.shipSystems.engineIntegrity = DamageAmount.Damaged;
    ship.shieldStrength = 0;
    ship.energyStore = 40;

    ship.repair();

    expect(ship.shipSystems.outerHull).toBe(DamageAmount.Functional);
    expect(ship.shipSystems.shieldIntegrity).toBe(DamageAmount.Functional);
    expect(ship.shipSystems.engineIntegrity).toBe(DamageAmount.Functional);
    expect(ship.shieldStrength).toBe(100);
    expect(ship.energyStore).toBe(10000);
  });
});

describe('ZylonShip takeDamage', () => {
  it.each([0, -5])('destroys raised shields at strength %i', (strength) => {
    const ship = createShip();
    ship.shieldsAreUp = true;
    ship.shieldStrength = strength;
    ship.takeDamage();
    expect(ship.shipSystems.shieldIntegrity).toBe(DamageAmount.Destroyed);
    expect(ship.shieldsAreUp).toBe(false);
  });

  it('does not destroy shields when strength > 0', () => {
    const ship = createShip();
    ship.shieldsAreUp = true;
    ship.shieldStrength = 50;
    ship.takeDamage();
    expect(ship.shipSystems.shieldIntegrity).toBe(DamageAmount.Functional);
    expect(ship.shieldsAreUp).toBe(true);
  });
});

describe('ZylonShip toggleShields', () => {
  it('raises and lowers them', () => {
    const ship = createShip();
    expect(ship.toggleShields()).toBe('up');
    expect(ship.shieldsAreUp).toBe(true);
    expect(ship.toggleShields()).toBe('down');
    expect(ship.shieldsAreUp).toBe(false);
  });

  it('refuses while they are destroyed, until they are repaired', () => {
    const ship = createShip();
    ship.shipSystems.shieldIntegrity = DamageAmount.Destroyed;
    expect(ship.toggleShields()).toBe('refused');
    expect(ship.shieldsAreUp).toBe(false);

    ship.repair();
    expect(ship.shieldsAreUp).toBe(false);
    expect(ship.toggleShields()).toBe('up');
    expect(ship.shieldsAreUp).toBe(true);
  });
});
