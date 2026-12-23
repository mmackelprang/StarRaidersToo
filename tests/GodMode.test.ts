import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DamageAmount, ShipType } from '@/core/types';
import { fakeEvent } from './helpers/dom';
import { startGame, stubPage, type RunningGame } from './helpers/game';

vi.mock('@babylonjs/core/Engines/engine', async () => (await import('./helpers/engine')).fakeEngineModule());

const games: RunningGame[] = [];
const start = async (...args: Parameters<typeof startGame>) => {
  const running = await startGame(...args);
  games.push(running);
  return running;
};
beforeEach(() => { stubPage(); });
afterEach(() => {
  for (const { game } of games.splice(0)) game.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const type = (running: RunningGame) => { for (const letter of 'ZYLON') running.press(`Key${letter}`); };
const named = ({ page }: RunningGame, name: string) => page.all().filter((e) => e.className === name);
const { Scout } = ShipType;

/** Chosen here, because the target after an arrival is a random one, now and then the sector of the ship */
function engageWarp(running: RunningGame, sector: number): void {
  running.press('KeyG');
  running.page.all().find((e) => e.children.length === 128)!.children[sector].dispatchEvent(fakeEvent('click'));
  running.press('Enter');
}

async function warpTo(running: RunningGame, sector: number): Promise<void> {
  engageWarp(running, sector);
  await running.play(7.2);
  expect(running.state().sector).toBe(sector);
}

/** One shot of an enemy ahead, until it has arrived */
async function takeHit(running: RunningGame): Promise<void> {
  running.uat.holdEnemy(0, [0, 0, -12]);
  running.uat.orderEnemyToFire(0);
  await running.play(0.5);
}

describe('The switch', () => {
  it('goes on and off, with a sound and a diamond each time, and does nothing else', async () => {
    const running = await start();
    const { energy, godMode, ...before } = running.state();
    expect(godMode).toBe(false);
    expect(named(running, 'hud-diamond')).toHaveLength(0);
    type(running);
    expect(running.state()).toMatchObject({ ...before, godMode: true });
    expect(running.sounds()).toEqual(['proximateImprobabilityDriveDetected']);
    expect(named(running, 'hud-diamond')).toHaveLength(1);
    type(running);
    expect(running.state()).toMatchObject({ ...before, godMode: false });
    expect(running.sounds()).toEqual(['gridwarpGovernorMalfunction']);
    expect(named(running, 'hud-diamond')).toHaveLength(0);
  });

  it('works in a pause too, and by five taps on the scanner', async () => {
    const running = await start();
    running.press('KeyT');
    running.press('KeyP');
    type(running);
    expect(running.state()).toMatchObject({ godMode: true, paused: true });
    const [scanner] = named(running, 'scanner-display');
    for (let i = 0; i < 5; i++) scanner.dispatchEvent(fakeEvent('pointerdown', { pointerType: 'touch' }));
    expect(running.state().godMode).toBe(false);
  });

  it('is off in the next game, and does nothing after the end', async () => {
    const first = await start();
    type(first);
    first.uat.setGalaxy({ 0: 'starbase' });
    await first.play(0.1);
    expect(first.end()).toContain('Victory');
    first.sounds();
    type(first);
    expect(first.sounds()).toEqual([]);
    expect((await start()).state().godMode).toBe(false);
  });
});

describe('In god mode', () => {
  it('hits cost nothing, with and without shields, but are heard', async () => {
    const running = await start({ 65: [Scout] });
    type(running);
    await warpTo(running, 65);
    running.press('Digit0');
    const { energy } = running.state();
    running.sounds();
    for (let i = 0; i < 20; i++) await takeHit(running);
    expect(running.sounds()).toEqual(Array(20).fill('hullHit'));
    running.press('KeyF');
    running.sounds();
    for (let i = 0; i < 25; i++) await takeHit(running);
    expect(running.sounds()).toEqual(Array(25).fill('forcefieldHit'));
    expect(running.state()).toMatchObject({ energy, shieldStrength: 100, shieldsUp: true, gameOver: false });
    expect(running.state().systems.shieldIntegrity).toBe(DamageAmount.Functional);
  });

  it('energy does not fall by time, shots or warps, so that a warp is always possible', async () => {
    const running = await start();
    running.uat.setShip({ energyStore: 1 });
    type(running);
    running.press('KeyF');
    running.press('Space');
    await running.play(3);
    await warpTo(running, 3);
    expect(running.state()).toMatchObject({ energy: 1, gameOver: false });
  });

  it('nothing but a victory can end the game', async () => {
    const running = await start();
    type(running);
    running.uat.setGalaxy({ 110: [Scout] });
    running.uat.setShip({ energyStore: 0 });
    await running.play(1);
    expect(running.end()).toBeNull();
    running.uat.setGalaxy({ 0: 'starbase', 110: [Scout] });
    type(running);
    await running.play(1);
    expect(running.end()).toContain('GridWarp core');
  });

  it('a starbase takes no harm from a torpedo of the player, and still repairs', async () => {
    const running = await start({ 65: 'starbase' });
    running.uat.setShip({ energyStore: 100 });
    type(running);
    await warpTo(running, 65);
    for (let i = 0; i < 3; i++) running.press('Space');
    await running.play(2);
    expect(running.state().torpedoes).toHaveLength(0); // They have hit
    expect(running.state().station).not.toBeNull();
    expect(running.state().galaxy[65].type).toBe('starbase');
    await running.play(8);
    expect(running.state().energy).toBe(10000);
  });

  it('raids go on, but the starbase stands after the countdown', async () => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ difficulty: 'Zylon Lord' }), setItem: () => {} });
    const running = await start({ 0: 'empty', 90: 'empty', 127: 'empty', 39: [Scout] }); // 40 is the last starbase
    type(running);
    running.uat.beginRaid(39, 40);
    await running.play(17);
    expect(running.state().raids[0].secondsLeft).toBeGreaterThan(50);
    running.sounds();
    await running.play(56);
    expect(running.state()).toMatchObject({ raids: [], gameOver: false });
    expect(running.state().galaxy[40].type).toBe('starbase');
    expect(running.state().galaxy[39].ships).toBe(1);
    expect(running.sounds()).toEqual([]);
  });

  it('marks show enemies, but not on the map, in a warp, in the viewer or after the end', async () => {
    const running = await start({ 65: [Scout, Scout], 66: [Scout] });
    const marks = () => named(running, 'enemy-mark').length + named(running, 'enemy-arrow').length;
    type(running);
    await warpTo(running, 65);
    running.uat.holdEnemy(0, [0, 0, -50]);
    running.uat.holdEnemy(1, [0, 0, 50]);
    await running.play(0.1);
    expect([named(running, 'enemy-mark').length, named(running, 'enemy-arrow').length]).toEqual([1, 1]);
    for (const key of ['KeyG', 'F10']) {
      running.press(key);
      await running.play(0.1);
      expect([key, marks()]).toEqual([key, 0]);
      running.press(key);
      await running.play(0.1);
      expect(marks()).toBe(2);
    }
    running.press('KeyP');
    type(running);
    await running.play(0.1);
    expect(marks()).toBe(0);
    type(running);
    await running.play(0.1);
    expect(marks()).toBe(2);
    running.press('KeyP');
    engageWarp(running, 66);
    await running.play(1);
    expect(running.state().warping).toBe(true);
    expect(marks()).toBe(0);
    await running.play(6.2);
    expect(marks()).toBe(1);
    running.uat.setGalaxy({ 0: 'starbase' });
    await running.play(0.1);
    expect(running.end()).toContain('Victory');
    expect(marks()).toBe(0);
  });

  it('arrows are at their places at once in the other view', async () => {
    const running = await start({ 65: [Scout] });
    type(running);
    await warpTo(running, 65);
    running.press('Digit0');
    running.uat.holdEnemy(0, [-60, 0, 5]);
    await running.play(1);
    running.press('KeyV');
    await running.play(0.04);
    const place = () => named(running, 'enemy-arrow')[0].style.transform;
    const atOnce = place();
    await running.play(1);
    expect(place()).toBe(atOnce);
  });

  it('a torpedo fired beside an enemy hits it, and the mark says so', async () => {
    const running = await start({ 65: [Scout] });
    await warpTo(running, 65);
    type(running);
    running.press('Digit0');
    running.uat.holdEnemy(0, [-25, 8, -60]);
    running.press('Space');
    await running.play(0.1);
    expect(running.state().enemies[0].lockedOn).toBe(true);
    await running.play(1);
    expect(running.state().enemies).toHaveLength(0);
    expect(running.state().galaxy[65].type).toBe('empty');
  });
});

describe('Without it, before or after', () => {
  it('a torpedo flies straight, and a hit without shields ends the game', async () => {
    const running = await start({ 65: [Scout] });
    type(running);
    type(running);
    await warpTo(running, 65);
    running.press('Digit0');
    running.uat.holdEnemy(0, [-25, 8, -60]);
    running.press('Space');
    await running.play(3);
    expect(running.state().enemies).toHaveLength(1);
    expect(running.state().energy).toBeLessThan(9995);
    expect(named(running, 'enemy-arrow')).toHaveLength(0);
    await takeHit(running);
    expect(running.end()).toContain('destroyed by Humon Fire');
  });

  it('a starbase can be destroyed', async () => {
    const running = await start({ 65: 'starbase' });
    type(running);
    type(running);
    await warpTo(running, 65);
    running.press('Space');
    await running.play(1);
    expect(running.state().galaxy[65].type).toBe('empty');
  });
});
