import { describe, it, expect } from 'vitest';
import { GameClock } from '@/core/GameClock';
import { SectorGridType } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { EntitySpawner } from '@/scene/EntitySpawner';
import { createCombat, createTestScene } from '../helpers/scene';

/** A damaged ship at a starbase */
function setUp() {
  const { combat, ship } = createCombat(createTestScene());
  const clock = new GameClock();
  const galaxy = new GalaxyMapModel(1);
  galaxy.map[ship.currentSectorNumber].sectorType = SectorGridType.Starbase;
  ship.energyStore = 500;
  ship.shieldStrength = 20;
  let repaired = 0;
  new EntitySpawner(combat, clock).populateSector(ship, galaxy, () => { repaired += 1; });
  return {
    clock,
    ship,
    combat,
    repaired: () => repaired,
    play: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) clock.advance(1 / 60, () => {}); },
  };
}

describe('Starbase', () => {
  it('stops the ship and repairs it after 8 seconds, once', () => {
    const { ship, combat, repaired, play } = setUp();
    expect(combat.activeStation).not.toBeNull();
    expect(ship.currentSpeed).toBe(0);
    play(7.9);
    expect([ship.energyStore, repaired()]).toEqual([500, 0]);
    play(0.1);
    expect([ship.energyStore, ship.shieldStrength, repaired()]).toEqual([10000, 100, 1]);
    play(20);
    expect(repaired()).toBe(1);
  });

  it('repairs nothing if the ship leaves after 4 seconds', () => {
    const { clock, ship, repaired, play } = setUp();
    play(4);
    clock.cancelSector();
    play(20);
    expect([ship.energyStore, repaired()]).toEqual([500, 0]);
  });
});
