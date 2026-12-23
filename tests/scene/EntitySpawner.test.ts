import { describe, it, expect } from 'vitest';
import { GameClock } from '@/core/GameClock';
import { SectorGridType } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { EntitySpawner } from '@/scene/EntitySpawner';
import { createCombat, createTestScene } from '../helpers/scene';

/** A damaged ship at a starbase. `log` holds what happened, each with the second of the game */
function setUp() {
  const { combat, ship } = createCombat(createTestScene());
  const clock = new GameClock();
  const galaxy = new GalaxyMapModel(1);
  galaxy.map[ship.currentSectorNumber].sectorType = SectorGridType.Starbase;
  ship.energyStore = 500;
  ship.shieldStrength = 20;
  const log: [number, string][] = [];
  const note = (what: string) => log.push([Number((clock.steps / 60).toFixed(2)), what]);
  const spawner = new EntitySpawner(combat, clock, {
    onMessage: (text) => {
      note(`message '${text}'`);
      return () => note(`no more '${text}'`);
    },
    onBeam: (on) => note(`beam ${on ? 'on' : 'off'}`),
    onRepaired: () => note(`repaired to ${ship.energyStore}, ${ship.shieldStrength}`),
  });
  spawner.populateSector(ship, galaxy);
  return {
    clock,
    ship,
    combat,
    spawner,
    log,
    play: (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) clock.advance(1 / 60, () => {}); },
  };
}

describe('Starbase', () => {
  it('stops the ship and repairs it in 12 seconds, once', () => {
    const { ship, combat, log, play } = setUp();
    expect(combat.activeStation).not.toBeNull();
    expect(ship.currentSpeed).toBe(0);
    play(7.9);
    expect(ship.energyStore).toBe(500);
    play(30);
    expect(log).toEqual([
      [2, "message 'Standby for repairs'"],
      [3.25, 'beam on'],
      [8, 'repaired to 10000, 100'],
      [8, "message 'Repairs completed'"],
      [12, "no more 'Repairs completed'"],
      [12, 'beam off'],
    ]);
  });

  it('stands still while the clock is paused', () => {
    const { clock, log, play } = setUp();
    play(1.5);
    clock.paused = true;
    play(20);
    expect(log).toEqual([]);
    clock.paused = false;
    play(0.5);
    expect(log).toHaveLength(1);
  });

  it.each([1, 2.5, 4, 9])('stops with everything it shows if the ship leaves after %d seconds', (seconds) => {
    const { spawner, log, play } = setUp();
    play(seconds);
    log.splice(0);
    spawner.leaveSector();
    expect(log).toEqual([[seconds, "message ''"], [seconds, 'beam off']]);
    play(20);
    expect(log).toHaveLength(2);
  });

  it.each([1, 4])('says for 4 seconds that the repair is aborted if the station is lost after %d', (seconds) => {
    const { ship, spawner, log, play } = setUp();
    play(seconds);
    log.splice(0);
    expect(spawner.loseStation()).toBe(true);
    play(20);
    expect(log).toEqual([
      [seconds, "message ''"],
      [seconds, 'beam off'],
      [seconds, "message 'Repairs aborted'"],
      [seconds + 4, "no more 'Repairs aborted'"],
      [seconds + 4, 'beam off'],
    ]);
    expect(ship.energyStore).toBe(500);
  });

  it('aborts nothing if the station is lost after the repair', () => {
    const { ship, spawner, log, play } = setUp();
    play(9);
    log.splice(0);
    expect(spawner.loseStation()).toBe(false);
    play(20);
    expect(log).toEqual([[9, "message ''"], [9, 'beam off']]);
    expect(ship.energyStore).toBe(10000);
  });
});
