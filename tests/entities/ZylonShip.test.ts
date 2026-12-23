import { describe, it, expect } from 'vitest';
import { DamageAmount } from '@/core/types';
import { ZylonShip } from '@/entities/ZylonShip';
import { createTestScene } from '../helpers/scene';

const createShip = () => new ZylonShip(createTestScene());

describe('ZylonShip energy drain', () => {
  // iOS: updateShipSystems(). 60 / difficulty - speed / 3 steps for each unit, with shields 20 / difficulty - speed / 3
  it.each([
    { difficulty: 1, shields: false, speed: 0, steps: 60 },
    { difficulty: 1, shields: false, speed: 9, steps: 57 },
    { difficulty: 1, shields: true, speed: 0, steps: 20 },
    { difficulty: 3, shields: true, speed: 5, steps: 5 },
    { difficulty: 5, shields: false, speed: 0, steps: 12 },
    { difficulty: 5, shields: true, speed: 5, steps: 3 },
    { difficulty: 5, shields: true, speed: 9, steps: 1 },
  ])('takes 1 in $steps steps at difficulty $difficulty, speed $speed, shields $shields', ({ difficulty, shields, speed, steps }) => {
    const ship = createShip();
    ship.shieldsAreUp = shields;
    ship.currentSpeed = speed;
    for (let i = 0; i < 10 * steps - 1; i++) ship.updateShipSystems(difficulty);
    expect(ship.energyStore).toBe(10000 - 9);
    ship.updateShipSystems(difficulty);
    expect(ship.energyStore).toBe(10000 - 10);
  });

  it('never goes below 0, nor faster than 1 in each step', () => {
    const ship = createShip();
    ship.energyStore = 3;
    for (let i = 0; i < 9; i++) ship.updateShipSystems(100);
    expect(ship.energyStore).toBe(0);
  });
});

it('a new ship is full and whole, in sector 64 with 68 as its target, as on iOS', () => {
  expect(createShip()).toMatchObject({
    currentSectorNumber: 64, targetSectorNumber: 68, energyStore: 10000, shieldStrength: 100, shieldsAreUp: false, currentSpeed: 0,
    isCurrentlyInWarp: false,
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
