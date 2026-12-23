import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { END_GAME_CAUSES } from '@/core/RankCalculator';
import { ShipType } from '@/core/types';
import { fakeEvent } from './helpers/dom';
import { FakeAudioContext } from './helpers/audio';
import { openGame, startGame, stubPage, type RunningGame } from './helpers/game';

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

/** Always the same galaxy */
function seededRandom(): () => number {
  let seed = 1;
  return () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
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
    // The galaxy that the game makes itself, because setGalaxy() of the hook stops the raids
    vi.spyOn(Math, 'random').mockImplementation(seededRandom());
    const { game, uat } = openGame(new AudioManager());
    try {
      const raids = () => {
        const state = uat.snapshot();
        return state.playing ? state.raids : null;
      };
      for (let i = 0; i < 100 && !raids(); i++) await vi.advanceTimersByTimeAsync(0);
      uat.draw(false);
      await vi.advanceTimersByTimeAsync((INTERVAL - 0.5) * 1000);
      expect(raids()).toEqual([]);
      await vi.advanceTimersByTimeAsync(1000);
      expect(raids()).toMatchObject([{ secondsLeft: null }]);
    } finally {
      game.dispose();
    }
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

  it('goes on while the player fights that very fleet: the starbase falls far away, and the enemies stay', async () => {
    const running = await attacked();
    warpTo(running, FLEET);
    await running.play(APPEARS + 0.1);
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.press('Digit0');
    await playUntil(running, 0.1);
    running.sounds();
    for (let i = 0; i < 20; i++) {
      await running.play(0.2);
      expect(running.state()).toMatchObject({ sector: FLEET, station: null, repairBeam: false, effects: [] });
      expect(running.state().enemies).toHaveLength(1);
    }
    expect(starbaseStands(running)).toBe(false);
    expect(running.sounds()).toEqual([LOST]);
    expect(running.end()).toBeNull();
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

describe('The line that tells of an attack', () => {
  const UNDER_ATTACK = 'STARBASE BETA 9 UNDER ATTACK FROM BETA 8';
  const SAFE = 'STARBASE BETA 9 IS SAFE';
  const DESTROYED = 'STARBASE BETA 9 DESTROYED';
  const element = (running: RunningGame) => running.page.all().find((e) => e.className.split(' ').includes('raid-line'))!;
  const line = (running: RunningGame) => element(running).visibleText().trim();
  const alerts = (running: RunningGame) => running.sounds().filter((name) => name === 'alert').length;

  it('comes with one alert when the attack begins, not before', async () => {
    const running = await start();
    running.uat.beginRaid(FLEET, STARBASE);
    await running.play(INTERVAL - 0.2);
    expect([line(running), alerts(running)]).toEqual(['', 0]);
    await running.play(0.4);
    expect([line(running), alerts(running)]).toEqual([`${UNDER_ATTACK}   0:55`, 1]);
    expect(FakeAudioContext.gainOf('alert')).toBe(0.5);
    await playUntil(running, 14.5);
    expect([line(running), alerts(running)]).toEqual([`${UNDER_ATTACK}   ! 0:15`, 0]);
  });

  it('sounds quieter while the voice speaks', async () => {
    const running = await start({ 66: [Scout] });
    running.uat.beginRaid(FLEET, STARBASE);
    await running.play(INTERVAL - WARP - 0.2);
    warpTo(running, 66);
    await running.play(WARP + 0.4); // The voice names the sector
    expect(line(running)).toContain(UNDER_ATTACK);
    expect(FakeAudioContext.gainOf('alert')).toBeCloseTo(0.15);
  });

  it('stays during a warp and over the map, and stands beside SHIELD FAILURE', async () => {
    const running = await attacked({ 66: [Scout] });
    warpTo(running, 66);
    await running.play(1);
    expect(line(running)).toContain(UNDER_ATTACK);
    await running.play(APPEARS);
    running.press('Digit0');
    running.press('KeyF');
    running.uat.setShip({ shieldStrength: 1 });
    running.uat.holdEnemy(0, [0, 0, -30]);
    running.uat.orderEnemyToFire(0);
    for (let i = 0; i < 50 && !running.shows('SHIELD FAILURE!'); i++) await running.play(0.1);
    expect(running.shows('SHIELD FAILURE!')).toBe(true);
    expect(line(running)).toContain(UNDER_ATTACK);
    expect(element(running).className).not.toContain('over-map');
    running.press('KeyG');
    expect(line(running)).toContain(UNDER_ATTACK);
    expect(element(running).className).toContain('over-map');
    running.press('KeyG');
    expect(element(running).className).not.toContain('over-map');
  });

  it('lies above the map and below the help', async () => {
    const { page } = await start();
    const layer = (name: string) => Number(page.all().find((e) => e.className.split(' ').includes(name))!.style.zIndex);
    expect(layer('raid-line')).toBeGreaterThan(layer('galactic-map-overlay'));
    expect(layer('raid-line')).toBeLessThan(layer('help-overlay'));
  });

  it('says for 4 seconds that the starbase was destroyed', async () => {
    const running = await attacked();
    await playUntil(running, 0);
    await running.play(0.1);
    expect(line(running)).toBe(DESTROYED);
    await running.play(3.7);
    expect(line(running)).toBe(DESTROYED);
    await running.play(0.4);
    expect(line(running)).toBe('');
  });

  it('says that it is safe once the fleet is destroyed', async () => {
    const running = await attacked();
    warpTo(running, FLEET);
    await running.play(APPEARS + 0.1);
    running.press('Digit0');
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.press('Space');
    await running.play(1);
    expect(line(running)).toBe(SAFE);
  });

  it('says so in god mode when the countdown ends', async () => {
    const running = await attacked();
    for (const letter of 'ZYLON') running.press(`Key${letter}`);
    expect(running.state().godMode).toBe(true);
    await playUntil(running, 0);
    await running.play(0.1);
    expect(line(running)).toBe(SAFE);
  });

  it('goes without a word when the player shoots the starbase', async () => {
    const running = await attacked();
    warpTo(running, STARBASE);
    await running.play(APPEARS + 0.5);
    running.press('Space');
    await running.play(1);
    expect(running.state().raids).toEqual([]);
    expect(line(running)).toBe('');
  });

  it('stands still in a pause and is hidden in the object viewer', async () => {
    const running = await attacked();
    const before = line(running);
    running.press('KeyP');
    await running.play(10);
    expect(line(running)).toBe(before);
    running.press('KeyP');
    running.press('F10');
    expect(running.state().paused).toBe(true);
    expect(line(running)).toBe('');
    running.press('Escape');
    expect(line(running)).toBe(before);
  });

  it('and the voice does not tell of a starbase once the game is over', async () => {
    const running = await attacked({ 66: [Scout] });
    await playUntil(running, WARP + 0.5);
    warpTo(running, 66);
    await running.play(WARP + 0.6); // The starbase has fallen while the voice names the sector
    expect(starbaseStands(running)).toBe(false);
    running.uat.setShip({ energyStore: 0 });
    await running.play(10);
    expect(running.end()).toBe(END_GAME_CAUSES.energyDepleted);
    const sounds = running.sounds();
    expect(sounds).toContain('entering_sector');
    expect(sounds).not.toContain(LOST);
  });

  it('is gone at the end of the game, when the last starbase falls', async () => {
    const running = await attacked(Object.fromEntries(OTHER_STARBASES.map((sector) => [sector, 'empty'])));
    await playUntil(running, 0);
    await running.play(1);
    expect(running.end()).toBe(END_GAME_CAUSES.allStationsDestroyed);
    expect(line(running)).toBe('');
  });

  it('is gone at the end of the game, when the last fleet was the attacking one', async () => {
    const running = await attacked({ 110: 'empty' });
    warpTo(running, FLEET);
    await running.play(APPEARS + 0.1);
    running.press('Digit0');
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.press('Space');
    await running.play(1);
    expect(running.end()).toBe(END_GAME_CAUSES.victory);
    expect(line(running)).toBe('');
  });
});

describe('The open map', () => {
  const cells = (running: RunningGame) => running.page.all().find((e) => e.className === 'classic-map')!.children;
  /** The sectors with a ring, and whether it is dashed */
  const rings = (running: RunningGame) => Object.fromEntries(cells(running).flatMap(({ style }, sector) =>
    (style.outline ? [[sector, style.outline.includes('dashed') ? 'dashed' : 'closed']] : [])));
  const signs = (running: RunningGame, ...sectors: number[]) => sectors.map((sector) => cells(running)[sector].textContent);
  const slider = (running: RunningGame) => running.page.all().find((e) => e.tag === 'input')!;
  const [ENEMY, STAR, NOTHING] = ['\u2666', '\u2726', '\u00B7'];

  it('follows a fleet at once, and keeps target and chosen quadrant', async () => {
    const running = await start({ 70: [Scout] });
    running.press('KeyG');
    running.click('ALPHA');
    running.uat.beginRaid(70, STARBASE);
    expect(rings(running)).toEqual({ [STARBASE]: 'dashed', 70: 'dashed' });
    await running.play(INTERVAL + 0.05);
    const { fleet } = running.state().raids[0];
    expect(fleet).not.toBe(70);
    expect(rings(running)).toEqual({ [STARBASE]: 'dashed', [fleet]: 'dashed' });
    expect(signs(running, 70, fleet)).toEqual([NOTHING, ENEMY]);
    expect(running.state().target).toBe(16);
    const { min, value, max } = slider(running);
    expect([min, value, max]).toEqual(['0', '16', '31']);
  });

  it('shows the attack at once, and then that the starbase is gone', async () => {
    const running = await start();
    running.press('KeyG');
    running.uat.beginRaid(FLEET, STARBASE);
    await running.play(INTERVAL + 0.05);
    expect(rings(running)).toEqual({ [FLEET]: 'closed', [STARBASE]: 'closed' });
    expect(signs(running, FLEET, STARBASE)).toEqual([ENEMY, STAR]);
    await playUntil(running, 0);
    await running.play(0.1);
    expect(rings(running)).toEqual({});
    expect(signs(running, FLEET, STARBASE)).toEqual([ENEMY, NOTHING]);
  });

  it('shows no rings any more once the fleet is destroyed and the starbase saved', async () => {
    const running = await attacked();
    warpTo(running, FLEET);
    await running.play(APPEARS + 0.1);
    running.press('Digit0');
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.press('Space');
    running.press('KeyG'); // While the torpedo flies
    expect(rings(running)).toEqual({ [FLEET]: 'closed', [STARBASE]: 'closed' });
    await running.play(1);
    expect(rings(running)).toEqual({});
    expect(signs(running, FLEET, STARBASE)).toEqual([NOTHING, STAR]);
  });

  it('opened later shows a raid that has begun meanwhile', async () => {
    const running = await attacked();
    running.press('KeyG');
    expect(rings(running)).toEqual({ [FLEET]: 'closed', [STARBASE]: 'closed' });
  });
});
