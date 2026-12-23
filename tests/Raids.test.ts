import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { END_GAME_CAUSES } from '@/core/RankCalculator';
import { ShipType } from '@/core/types';
import type { FleetRaids } from '@/galaxy/FleetRaids';
import { fakeEvent } from './helpers/dom';
import { startGame, stubPage, type RunningGame } from './helpers/game';

vi.mock('@babylonjs/core/Engines/engine', async () => (await import('./helpers/engine')).fakeEngineModule());

const { Scout } = ShipType;
/** As Lord, because the raids are quickest there: seconds between two moves, and of an attack by one ship */
const INTERVAL = 16;
const COUNTDOWN = 55;
/** A warp, and until the sector fills */
const WARP = 6;
const APPEARS = 7;
/** One ship next to a starbase in the beta quadrant. startGame() puts the starbase there */
const FLEET = 39;
const STARBASE = 40;
const OTHER_STARBASES = [0, 90, 127];

const games: RunningGame[] = [];
beforeEach(() => {
  stubPage();
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ difficulty: 'Zylon Lord' }), setItem: () => {} });
});
afterEach(() => {
  for (const { game } of games.splice(0)) game.dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function start(sectors: Parameters<typeof startGame>[0] = {}): Promise<RunningGame> {
  const running = await startGame({ [FLEET]: [Scout], ...sectors });
  games.push(running);
  return running;
}

/** The attack has just begun */
async function attacked(sectors: Parameters<typeof startGame>[0] = {}): Promise<RunningGame> {
  const running = await start(sectors);
  running.uat.beginRaid(FLEET, STARBASE);
  await running.play(INTERVAL + 0.05);
  expect(secondsLeft(running)).toBeCloseTo(COUNTDOWN, 0);
  running.sounds();
  return running;
}

const secondsLeft = (running: RunningGame) => running.state().raids[0]?.secondsLeft;
/** Play until so many seconds are left */
const playUntil = (running: RunningGame, seconds: number) => running.play(secondsLeft(running)! - seconds);

function choose(running: RunningGame, sector: number): void {
  running.page.all().find((e) => e.children.length === 128)!.children[sector].dispatchEvent(fakeEvent('click'));
}

function warpTo(running: RunningGame, sector: number): void {
  running.press('KeyG');
  choose(running, sector);
  running.press('Enter');
  expect(running.state().warping).toBe(true);
}

const starbaseStands = (running: RunningGame) => running.state().galaxy[STARBASE].type === 'starbase';
const LOST = 'betaStationDestroyed';

describe('A raid', () => {
  it('begins by itself, at the pace of the difficulty', async () => {
    const running = await start();
    (running.game as unknown as { raids: FleetRaids }).raids.automatic = true; // The hook stops them
    await running.play(INTERVAL - 0.5);
    expect(running.state().raids).toEqual([]);
    await running.play(1);
    expect(running.state().raids).toMatchObject([{ secondsLeft: null }]);
  });

  it('that nobody stops takes the starbase, and the voice names its quadrant', async () => {
    const running = await attacked();
    await playUntil(running, 0.2);
    expect(starbaseStands(running)).toBe(true);
    expect(running.sounds()).toEqual([]);
    await running.play(0.4);
    expect(starbaseStands(running)).toBe(false);
    expect(running.state().raids).toEqual([]);
    expect(running.state().galaxy[FLEET].ships).toBe(1);
    await running.play(5);
    expect(running.sounds()).toEqual([LOST]);
    expect(running.end()).toBeNull();
  });

  it.each(['in flight', 'during a warp'])('on the last starbase, far away, ends the game: %s', async (when) => {
    const running = await attacked(Object.fromEntries(OTHER_STARBASES.map((sector) => [sector, 'empty'])));
    await playUntil(running, 2);
    if (when === 'during a warp') warpTo(running, 66);
    running.sounds();
    await running.play(10);
    expect(running.end()).toBe(END_GAME_CAUSES.allStationsDestroyed);
    expect(running.state()).toMatchObject({ sector: 64, raids: [], effects: [] });
    const sounds = running.sounds();
    expect(sounds.filter((name) => name === 'death')).toHaveLength(1);
    expect(sounds).not.toContain(LOST);
  });

  it('is over when the player destroys the fleet in its sector, and the starbase stands', async () => {
    const running = await attacked();
    warpTo(running, FLEET);
    await running.play(APPEARS + 0.1);
    running.press('Digit0');
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.press('Space');
    await running.play(1);
    expect(running.state()).toMatchObject({ enemies: [], raids: [] });
    await running.play(COUNTDOWN);
    expect(starbaseStands(running)).toBe(true);
    expect(running.sounds()).not.toContain(LOST);
  });

  it('is over when the player shoots the starbase, and only the usual comment follows', async () => {
    const running = await attacked();
    warpTo(running, STARBASE);
    await running.play(APPEARS + 0.5);
    running.press('Space');
    await running.play(3);
    expect(running.state()).toMatchObject({ station: null, raids: [] });
    const sounds = running.sounds();
    expect(sounds).toContain('badIdea');
    expect(sounds).not.toContain(LOST);
  });
});

describe('Whoever warps to a fleet', () => {
  it('finds it there, also after choosing another target during the warp', async () => {
    const running = await start({ 66: [Scout] });
    running.uat.beginRaid(66, STARBASE);
    await running.play(INTERVAL - 4);
    warpTo(running, 66);
    await running.play(1);
    running.press('KeyG');
    choose(running, 100);
    running.press('KeyG');
    expect(running.state()).toMatchObject({ warping: true, target: 100 });
    await running.play(WARP + 0.2); // It would have moved meanwhile
    expect(running.state().sector).toBe(66);
    expect(running.state().enemies).toHaveLength(1);
    await running.play(INTERVAL);
    expect(running.state().raids).toMatchObject([{ fleet: 66 }]);
  });

  it('holds it only as long as they stay', async () => {
    const running = await start({ 66: [Scout] });
    running.uat.beginRaid(66, STARBASE);
    await running.play(INTERVAL - 4);
    warpTo(running, 66);
    await running.play(APPEARS);
    warpTo(running, 100);
    await running.play(WARP + INTERVAL);
    expect(running.state().raids[0].fleet).not.toBe(66);
  });
});

describe('A starbase that falls', () => {
  const MESSAGES = ['Standby for repairs', 'Repairs completed', 'Repairs aborted'];
  const messages = (running: RunningGame) => MESSAGES.filter((text) => running.shows(text));

  /** Warp to the starbase, which falls so many seconds after the arrival */
  async function arriveBeforeTheFall(seconds: number): Promise<RunningGame> {
    const running = await attacked();
    await playUntil(running, WARP + seconds);
    warpTo(running, STARBASE);
    running.uat.setShip({ energyStore: 500 });
    await playUntil(running, 0.1);
    running.sounds();
    return running;
  }

  it('during the repair explodes, and repairs nothing', async () => {
    const running = await arriveBeforeTheFall(6);
    expect(running.state()).toMatchObject({ sector: STARBASE, repairBeam: true });
    await running.play(0.2);
    expect(running.state()).toMatchObject({ station: null, repairBeam: false, effects: Array(8).fill('stationExplosion') });
    await running.play(2.3);
    expect(messages(running)).toEqual(['Repairs aborted']);
    await running.play(10);
    expect(messages(running)).toEqual([]);
    expect(running.state().energy).toBeLessThan(500);
    const sounds = running.sounds();
    expect(sounds).toEqual(expect.arrayContaining([LOST, 'alert', expect.stringMatching(/^explosion/)]));
    for (const name of ['badIdea', 'refuelComplete']) expect(sounds).not.toContain(name);
  });

  it('after the repair explodes without a word about repairs', async () => {
    const running = await arriveBeforeTheFall(10);
    await running.play(3);
    expect(running.state()).toMatchObject({ station: null, repairBeam: false });
    expect(messages(running)).toEqual([]);
    expect(running.sounds()).not.toContain('alert');
  });

  it('between arrival and its appearance never appears', async () => {
    const running = await arriveBeforeTheFall(0.5);
    expect(running.state()).toMatchObject({ sector: STARBASE, station: null });
    for (let i = 0; i < 24; i++) {
      await running.play(0.5);
      expect(running.state()).toMatchObject({ station: null, repairBeam: false, effects: [] });
      expect(messages(running)).toEqual([]);
    }
    expect(running.state().speed).toBe(3); // That of an empty sector
    expect(running.state().energy).toBeLessThan(500);
    expect(running.sounds().filter((name) => name !== 'wopr')).toEqual([LOST]);
  });

  it('during the warp to it is not there at the arrival', async () => {
    const running = await arriveBeforeTheFall(-3);
    await running.play(3 + 2);
    expect(running.state()).toMatchObject({ sector: STARBASE, warping: false, station: null, speed: 3 });
  });

  it('behind a ship that warps away does not stop the warp', async () => {
    const running = await attacked({ 66: [Scout] });
    await playUntil(running, APPEARS + 6 + 3);
    warpTo(running, STARBASE);
    await playUntil(running, 3);
    expect(running.state().station).not.toBeNull();
    warpTo(running, 66);
    await running.play(APPEARS + 0.2);
    expect(starbaseStands(running)).toBe(false);
    expect(running.state()).toMatchObject({ sector: 66, warping: false, effects: [] });
    expect(running.state().enemies).toHaveLength(1);
  });
});

describe('The countdown', () => {
  it('stands still in a pause', async () => {
    const running = await attacked();
    running.press('KeyP');
    const before = secondsLeft(running);
    await running.play(60);
    expect(secondsLeft(running)).toBe(before);
    running.press('KeyP');
    await running.play(1);
    expect(secondsLeft(running)).toBeCloseTo(before! - 1, 1);
  });

  it('runs on during a warp and on the map', async () => {
    const running = await attacked();
    const before = secondsLeft(running)!;
    running.press('KeyG');
    await running.play(5);
    expect(secondsLeft(running)).toBeCloseTo(before - 5, 1);
    running.press('KeyG');
    warpTo(running, 66);
    await running.play(5);
    expect(running.state().warping).toBe(true);
    expect(secondsLeft(running)).toBeCloseTo(before - 10, 1);
  });
});
