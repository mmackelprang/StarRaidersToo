import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FakeAudioContext } from './helpers/audio';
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

/** Warp as a player does. Arrives after 6 seconds, and 1 second later the sector fills */
function warpTo(running: RunningGame, sector: number): void {
  running.press('KeyG');
  clickSector(running, sector);
  running.press('Enter');
  expect(running.state().warping).toBe(true);
}

function clickSector({ page }: RunningGame, sector: number): void {
  const grid = page.all().find((e) => e.children.length === 128)!;
  grid.children[sector].dispatchEvent(fakeEvent('click'));
}

describe('The target on the galactic map', () => {
  const slide = ({ page }: RunningGame, sector: number) => {
    const slider = page.all().find((e) => e.type === 'range')!;
    slider.value = String(sector);
    slider.dispatchEvent(fakeEvent('input'));
    return slider;
  };

  it('follows a click, the slider and the quadrant buttons', async () => {
    const running = await start();
    running.press('KeyG');
    clickSector(running, 100);
    expect(running.state().target).toBe(100);
    slide(running, 7);
    expect(running.state().target).toBe(7);
    running.click('GAMMA');
    expect(running.state().target).toBe(80);
  });

  it('stays while the object viewer stops the game', async () => {
    const running = await start();
    running.press('KeyG');
    running.press('F10');
    running.sounds();
    const { target } = running.state();
    clickSector(running, 100);
    running.click('GAMMA');
    const slider = slide(running, 7);
    expect(running.state().target).toBe(target);
    expect(slider.value).toBe(String(target));
    expect(running.sounds()).toEqual([]);
  });

  it('is the new one on a map that is open at the arrival', async () => {
    const running = await start();
    warpTo(running, 66);
    running.press('KeyG');
    await running.play(6.1);
    const { sector, target } = running.state();
    expect(sector).toBe(66);
    expect(target).not.toBe(66);
    const slider = running.page.all().find((e) => e.type === 'range')!;
    expect(slider.value).toBe(String(target));
  });

  it('moves on from the new one after the arrival, whatever quadrant was chosen before', async () => {
    const running = await start();
    running.press('KeyG');
    running.click('ALPHA');
    running.press('Enter');
    await running.play(5);
    vi.spyOn(Math, 'random').mockReturnValue(0.8); // Of 0 to 126
    await running.play(1.1);
    vi.mocked(Math.random).mockRestore();
    expect(running.state()).toMatchObject({ sector: 16, target: 101 });
    running.press('KeyG');
    running.press('ArrowRight');
    expect(running.state().target).toBe(102);
  });
});

describe('Timers of a sector', () => {
  const damage = ({ uat }: RunningGame) => uat.setShip({ energyStore: 500 });

  it('a starbase repairs the ship 8 seconds after it appears', async () => {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(5.9);
    expect(running.state().sector).toBe(64);
    await running.play(0.2);
    expect(running.state()).toMatchObject({ sector: 66, warping: false, station: null });
    await running.play(1);
    expect(running.state().station).not.toBeNull();
    damage(running);
    await running.play(7.8);
    expect(running.state().energy).toBeLessThan(600);
    await running.play(0.2);
    expect(running.state().energy).toBeGreaterThan(9990);
    expect(running.sounds()).toContain('refuelComplete');
  });

  it('a warp during the repair ends it', async () => {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(11);
    damage(running);
    warpTo(running, 67);
    await running.play(10);
    expect(running.state().sector).toBe(67);
    expect(running.state().energy).toBeLessThan(600);
    expect(running.sounds()).not.toContain('refuelComplete');
  });

  /** Shoot the starbase in 66 a second after it appears */
  async function shootStarbase(): Promise<RunningGame> {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(8);
    damage(running);
    running.press('Space');
    await running.play(0.7);
    expect(running.state().station).toBeNull();
    running.sounds();
    return running;
  }

  it('a starbase that was shot repairs nothing, and the voice comments on it', async () => {
    const running = await shootStarbase();
    await running.play(2);
    expect(running.sounds()).toContain('badIdea');
    await running.play(10);
    expect(running.state().energy).toBeLessThan(600);
    expect(running.sounds()).not.toContain('refuelComplete');
  });

  it('a warp takes the comment back', async () => {
    const running = await shootStarbase();
    warpTo(running, 67);
    await running.play(5);
    expect(running.sounds()).not.toContain('badIdea');
  });

  it('a warp right after the arrival leaves the enemies of that sector behind', async () => {
    const running = await start({ 66: [0] });
    warpTo(running, 66);
    await running.play(6.5);
    expect(running.state().sector).toBe(66);
    warpTo(running, 67);
    await running.play(3);
    expect(running.state().enemies).toEqual([]);
    await running.play(5);
    expect(running.state()).toMatchObject({ sector: 67, enemies: [] });
  });

  it('a ship that dies during a warp does not arrive', async () => {
    const running = await start({ 66: [0] });
    warpTo(running, 66);
    await running.play(3);
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).toContain('GridWarp core containment failure');
    running.sounds();
    await running.play(10);
    expect(running.state()).toMatchObject({ sector: 64, enemies: [] });
    expect(running.sounds()).toEqual([]);
  });

  it.each([
    ['during a warp', 3],
    ['right after the arrival', 6.5],
    ['during a repair', 11],
  ])('a new game %s hears nothing from the old one', async (_, seconds) => {
    const old = await start({ 66: 'starbase' });
    warpTo(old, 66);
    await old.play(seconds);
    games.splice(0);
    old.game.dispose();
    const next = await start();
    await next.play(12);
    expect(next.state()).toMatchObject({ sector: 64, target: 68, station: null, warping: false });
    expect(next.sounds()).toEqual([]);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1); // The next frame
  });
});

describe('Pause', () => {
  const contexts = () => FakeAudioContext.all.map(({ state }) => state);
  const hideTab = (hidden: boolean) => {
    Object.assign(document, { hidden });
    document.dispatchEvent(new Event('visibilitychange'));
  };
  const rest = ({ state }: RunningGame) => {
    const { stars, energy, enemies, torpedoes } = state();
    return { stars, energy, enemies, torpedoes };
  };

  it('P stops everything, sound too, and P goes on', async () => {
    const running = await start({ 66: [2] });
    warpTo(running, 66);
    await running.play(8);
    running.press('Space');
    running.press('KeyP');
    const before = rest(running);
    expect(before.torpedoes.filter(({ owner }) => owner === 'player')).toHaveLength(1); // The enemy may have fired too
    expect(running.shows('PAUSED')).toBe(true);
    await running.play(30);
    expect(rest(running)).toEqual(before);
    expect(new Set(contexts())).toEqual(new Set(['suspended']));
    running.press('KeyP');
    expect(running.shows('PAUSED')).toBe(false);
    expect(new Set(contexts())).toEqual(new Set(['running']));
    await running.play(0.1);
    expect(rest(running)).not.toEqual(before);
  });

  it('only P and H work meanwhile, and nothing sounds', async () => {
    const running = await start();
    running.press('KeyG');
    running.press('KeyP');
    running.sounds();
    const { stars: _, ...before } = running.state();
    for (const code of ['Space', 'KeyF', 'KeyV', 'KeyG', 'KeyT', 'Digit7', 'Equal', 'ArrowRight', 'Enter', 'F10']) running.press(code);
    clickSector(running, 100);
    running.click('ALPHA');
    running.click('ENGAGE WARP');
    await running.play(1);
    expect(running.state()).toMatchObject(before);
    expect(running.shows('OBJECT VIEWER')).toBe(false);
    expect(running.sounds()).toEqual([]);
    expect(contexts()).toEqual(['suspended']);
    running.press('KeyH');
    expect(running.shows('CONTROLS')).toBe(true);
    running.press('KeyH');
    expect(running.shows('CONTROLS')).toBe(false);
    expect(running.shows('PAUSED')).toBe(true);
  });

  it('a warp takes 6 seconds of the game, however long the pause', async () => {
    const running = await start();
    warpTo(running, 66);
    await running.play(3);
    running.press('KeyP');
    await running.play(60);
    running.press('KeyP');
    await running.play(2.9);
    expect(running.state().warping).toBe(true);
    await running.play(0.2);
    expect(running.state()).toMatchObject({ warping: false, sector: 66 });
  });

  it('a hidden tab pauses, and coming back does not go on by itself', async () => {
    const running = await start();
    hideTab(true);
    expect(running.state().paused).toBe(true);
    hideTab(false);
    expect(running.state().paused).toBe(true);
    expect(running.shows('PAUSED')).toBe(true);
    hideTab(true); // Does not toggle
    running.press('KeyP');
    expect(running.state().paused).toBe(false);
  });

  it('a game that finishes loading in a hidden tab waits', async () => {
    Object.assign(document, { hidden: true });
    const running = await start();
    expect(running.state().paused).toBe(true);
    expect(contexts()).toEqual(['suspended']);
  });

  it('the object viewer stops the game without the word, and closing it goes on', async () => {
    const running = await start();
    running.press('F10');
    expect(running.state().paused).toBe(true);
    expect(running.shows('PAUSED')).toBe(false);
    running.press('KeyP'); // The viewer uses it for the previous object
    expect(running.shows('Humon Torpedo')).toBe(true);
    running.press('Escape');
    expect(running.state().paused).toBe(false);
    expect(contexts()).toEqual(['running']);
  });

  it('a tab hidden while the viewer is open leaves the game paused after it', async () => {
    const running = await start();
    running.press('F10');
    hideTab(true);
    hideTab(false);
    running.press('Escape');
    expect(running.state().paused).toBe(true);
    expect(running.shows('PAUSED')).toBe(true);
    running.press('KeyP');
    expect(running.state().paused).toBe(false);
  });

  it('is impossible after the end, and the next game starts without', async () => {
    const first = await start();
    first.uat.setShip({ energyStore: 0 });
    await first.play(0.1);
    expect(first.end()).not.toBeNull();
    first.press('KeyP');
    hideTab(true);
    hideTab(false);
    expect(first.state().paused).toBe(false);
    expect(first.shows('PAUSED')).toBe(false);
    first.game.dispose();
    games.splice(0);
    const second = await start();
    second.press('KeyP');
    second.game.dispose();
    games.splice(0);
    const third = await start();
    expect(third.state().paused).toBe(false);
    const { energy } = third.state();
    await third.play(2);
    expect(third.state().energy).toBeLessThan(energy);
    third.press('KeyP');
    expect(third.state().paused).toBe(true); // Not switched twice by keys of the older games
  });
});

it('the hum of the engine does not outlive the ship', async () => {
  const running = await start();
  await running.play(0.1);
  expect(FakeAudioContext.gainOf('ship_hum')).toBeGreaterThan(0);
  running.uat.setShip({ energyStore: 0 });
  await running.play(1);
  expect(FakeAudioContext.gainOf('ship_hum')).toBe(0);
});
