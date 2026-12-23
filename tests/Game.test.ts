import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import type { ScannerTarget } from '@/ui/ScannerDisplay';
import { AudioManager } from '@/audio/AudioManager';
import { Game } from '@/Game';
import { GalacticMap3D } from '@/ui/GalacticMap3D';
import { PATIENCE } from '@/core/Loading';
import { FakeAudioContext, soundServer } from './helpers/audio';
import { fakeEvent, media, type FakeElement } from './helpers/dom';
import { openGame, pageShows, startGame, stubPage, type RunningGame } from './helpers/game';
import { particlesAreDrawn } from './helpers/scene';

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

  it('stays while a pause stops the game', async () => {
    const running = await start();
    running.press('KeyG');
    running.press('KeyP');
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
    await running.play(5);
    vi.spyOn(Math, 'random').mockReturnValue(0.8); // Of 0 to 126. Left to chance it is 66 now and then
    await running.play(1.1);
    vi.mocked(Math.random).mockRestore();
    const { sector, target } = running.state();
    expect([sector, target]).toEqual([66, 101]);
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
    ['while "Standby for repairs" is typed', 9.5],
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

describe('The repair at a starbase', () => {
  const MESSAGES = ['Standby for repairs', 'Repairs completed', 'Repairs aborted'];
  /** What the player notices of it now */
  const seen = (running: RunningGame) => ({
    messages: MESSAGES.filter((text) => running.shows(text)),
    beam: running.state().repairBeam,
    typing: FakeAudioContext.looping.has('wopr'),
  });
  const NOTHING = { messages: [], beam: false, typing: false };

  /** Some seconds after the starbase appeared */
  async function arrive(seconds: number, others: Parameters<typeof start>[0] = {}): Promise<RunningGame> {
    const running = await start({ 66: 'starbase', ...others });
    warpTo(running, 66);
    await running.play(7 + seconds);
    expect(running.state().station).not.toBeNull();
    running.uat.setShip({ energyStore: 500 });
    return running;
  }

  it('types its messages with a rattle, and shows the beam', async () => {
    const running = await arrive(1.8);
    expect(seen(running)).toEqual(NOTHING);
    await running.play(0.7);
    expect(seen(running)).toEqual({ messages: [], beam: false, typing: true });
    expect(running.shows('Stan')).toBe(true);
    await running.play(2);
    expect(seen(running)).toEqual({ messages: ['Standby for repairs'], beam: true, typing: false });
    await running.play(3.8);
    expect(running.sounds()).toEqual(expect.arrayContaining(['refuelComplete', 'wopr']));
    await running.play(1.7);
    expect(seen(running)).toEqual({ messages: ['Repairs completed'], beam: true, typing: false });
    await running.play(2.2);
    expect(seen(running)).toEqual(NOTHING);
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1); // The next frame
  });

  it('stands still during a pause, letters too, and goes on afterwards', async () => {
    const running = await arrive(2.5);
    running.press('KeyP');
    await running.play(20);
    expect(running.shows('Stan')).toBe(true);
    expect(seen(running)).toEqual({ messages: [], beam: false, typing: true });
    expect(running.state().energy).toBe(500);
    running.press('KeyP');
    await running.play(2);
    expect(seen(running)).toEqual({ messages: ['Standby for repairs'], beam: true, typing: false });
  });

  it.each([2.5, 5, 8.5, 10])('is gone at once with a warp after %d seconds, and stays away', async (seconds) => {
    const running = await arrive(seconds);
    running.sounds();
    warpTo(running, 67);
    expect(seen(running)).toEqual(NOTHING);
    for (let i = 0; i < 28; i++) {
      await running.play(0.5);
      expect(seen(running)).toEqual(NOTHING);
    }
    expect(running.sounds()).not.toContain('wopr');
  });

  it.each([2.5, 5])('is gone at once when the ship dies after %d seconds', async (seconds) => {
    const running = await arrive(seconds);
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(seen(running)).toEqual(NOTHING);
    running.sounds();
    await running.play(15);
    expect(seen(running)).toEqual(NOTHING);
    expect(running.sounds()).toEqual([]);
  });

  it('goes on when the ship turns away', async () => {
    const running = await arrive(4);
    window.dispatchEvent(fakeEvent('keydown', { code: 'ArrowRight' }));
    await running.play(3);
    window.dispatchEvent(fakeEvent('keyup', { code: 'ArrowRight' }));
    expect(running.state().station![2]).toBeGreaterThan(-45);
    expect(seen(running).beam).toBe(true);
    await running.play(1.5);
    expect(running.state().energy).toBeGreaterThan(9990);
  });

  const shoot = async (running: RunningGame) => {
    running.sounds();
    running.press('Space');
    await running.play(0.7);
    expect(running.state().station).toBeNull();
  };

  it('is aborted when the player shoots the starbase', async () => {
    const running = await arrive(4);
    await shoot(running);
    expect(running.sounds()).toEqual(expect.arrayContaining(['alert', 'wopr']));
    expect(seen(running)).toEqual({ messages: [], beam: false, typing: true });
    await running.play(2);
    expect(seen(running)).toEqual({ messages: ['Repairs aborted'], beam: false, typing: false });
    await running.play(3);
    expect(seen(running)).toEqual(NOTHING);
    await running.play(10);
    expect(running.state().energy).toBeLessThan(600);
    expect(running.sounds()).not.toContain('refuelComplete');
  });

  it('is not aborted after it is done', async () => {
    const running = await arrive(9);
    await shoot(running);
    expect(running.sounds()).not.toContain('alert');
    await running.play(3);
    expect(seen(running)).toEqual(NOTHING);
  });

  it('says nothing more when the last starbase is shot, because that ends the game', async () => {
    const running = await arrive(4, { 0: 'empty', 40: 'empty', 90: 'empty', 127: 'empty' });
    running.sounds();
    running.press('Space');
    await running.play(1);
    expect(running.end()).not.toBeNull();
    expect(seen(running)).toEqual(NOTHING);
    await running.play(5);
    expect(seen(running)).toEqual(NOTHING);
    const sounds = running.sounds();
    expect(sounds.filter((name) => name === 'death')).toHaveLength(1);
    for (const name of ['alert', 'wopr', 'badIdea']) expect(sounds).not.toContain(name);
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

  it('the object viewer hides the HUD, the tint and the messages, and brings back what was there', async () => {
    const running = await start({ 66: 'starbase' });
    const tint = () => running.page.all().find(({ className }) => className === 'shield-tint')!.style.display !== 'none';
    const texts = ['SPD:', 'SECTOR CLEARED', 'Standby for repairs'];
    const shown = () => ({ tint: tint(), texts: texts.filter((text) => running.shows(text)) });
    warpTo(running, 66);
    await running.play(6.1);
    running.press('KeyF');
    await running.play(5);
    const before = shown();
    expect(before).toEqual({ tint: true, texts });
    running.press('F10');
    await running.play(1);
    expect(shown()).toEqual({ tint: false, texts: [] });
    running.press('Escape');
    expect(shown()).toEqual(before);
    running.press('KeyF');
    await running.play(0.1);
    running.press('F10');
    running.press('Escape');
    expect(shown()).toEqual({ ...before, tint: false });
  });

  it.each(['KeyG', 'KeyH'])('with %s open, F10 is refused, and the key still closes it', async (key) => {
    const running = await start();
    running.press(key);
    running.sounds();
    running.press('F10');
    expect(running.shows('OBJECT VIEWER')).toBe(false);
    expect(running.state().paused).toBe(false);
    expect(running.sounds()).toEqual(['torpedo_fail']);
    running.press(key);
    running.press('F10');
    expect(running.shows('OBJECT VIEWER')).toBe(true);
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

describe('The tactical display and the scanner', () => {
  const targets = ({ game }: RunningGame) =>
    (game as unknown as { scannerDisplay: { targets: ScannerTarget[] } }).scannerDisplay.targets;
  const isShown = (running: RunningGame) => {
    const { isVisible } = (running.game as unknown as { scannerDisplay: { isVisible: boolean } }).scannerDisplay;
    expect(running.shows('Enemies In Sector')).toBe(isVisible); // Always together
    return isVisible;
  };

  /** Two enemies in reach of the scanner, one behind on the right, and nearer one ahead on the left */
  async function scan(): Promise<RunningGame> {
    const running = await start({ 66: [0, 0] });
    warpTo(running, 66);
    await running.play(7.1);
    running.press('Digit0');
    running.press('KeyT');
    running.uat.holdEnemy(0, [30, 0, 40]);
    running.uat.holdEnemy(1, [-20, 0, -45]);
    await running.play(0.1);
    return running;
  }

  it('T shows both, with a dot for each enemy and the distance of the nearest', async () => {
    const running = await scan();
    expect(isShown(running)).toBe(true);
    expect(targets(running).map((t) => t.isVisible)).toEqual([false, true]);
    for (const text of ['Enemies In Sector: 2', 'DISTANCE TO TARGET - 49', 'Shields: DOWN', '\u0398: 0.0', '\u0278: 0.0']) {
      expect(running.shows(text)).toBe(true);
    }
    running.press('KeyV');
    await running.play(0.1);
    expect(targets(running).map((t) => t.isVisible)).toEqual([true, false]);
    running.press('KeyT');
    await running.play(0.1);
    expect(isShown(running)).toBe(false);
  });

  it('a turn shows as phi, and moves the dots', async () => {
    const running = await scan();
    window.dispatchEvent(fakeEvent('keydown', { code: 'ArrowRight' }));
    await running.play(0.5);
    window.dispatchEvent(fakeEvent('keyup', { code: 'ArrowRight' }));
    const phi = running.page.all().find((e) => e.textContent.startsWith('\u0278'))!.textContent;
    expect(Number(phi.slice(3))).toBeGreaterThan(10);
    expect(Number(phi.slice(3))).toBeLessThan(17);
    expect(running.shows('\u0398: 0.0')).toBe(true);
    expect(targets(running)[1].worldX).toBeLessThan(-25);
  });

  it('a warp hides them, and they come back with the arrival, empty', async () => {
    const running = await scan();
    warpTo(running, 67);
    await running.play(0.1);
    expect(isShown(running)).toBe(false);
    expect(targets(running)).toEqual([]);
    await running.play(6.1);
    expect(isShown(running)).toBe(true);
    expect(targets(running)).toEqual([]);
    expect(running.shows('NO ENEMY TARGETS')).toBe(true);
  });

  it('the open map hides them', async () => {
    const running = await scan();
    running.press('KeyG');
    await running.play(0.1);
    expect(isShown(running)).toBe(false);
    running.press('KeyG');
    await running.play(0.1);
    expect(isShown(running)).toBe(true);
  });

  it('they are gone when the ship dies', async () => {
    const running = await scan();
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(isShown(running)).toBe(false);
    expect(targets(running)).toEqual([]);
  });

  it('stand still during a pause, and are hidden while the object viewer is open', async () => {
    const running = await scan();
    const beam = () => (running.game as unknown as { scannerDisplay: { beamAngle: number } }).scannerDisplay.beamAngle;
    for (const [on, off] of [['KeyP', 'KeyP'], ['F10', 'Escape']]) {
      running.press(on);
      const before = { angle: beam(), targets: [...targets(running)] };
      await running.play(2);
      const isPause = on === 'KeyP';
      expect({ angle: beam(), targets: targets(running) }).toEqual({ ...before, targets: isPause ? before.targets : [] });
      expect(isShown(running)).toBe(isPause);
      running.press(off);
      await running.play(0.1);
      expect(beam()).not.toBe(before.angle);
      expect(isShown(running)).toBe(true);
      expect(targets(running)).toHaveLength(2);
    }
  });
});

describe('Explosions and trails', () => {
  const sceneOf = ({ game }: RunningGame) => (game as unknown as { ctx: { scene: Scene } }).ctx.scene;
  const particles = (running: RunningGame) => {
    return (sceneOf(running).particleSystems as ParticleSystem[]).map(({ name, emitter, particles }) => ({
      name,
      at: (emitter as AbstractMesh).getAbsolutePosition().asArray().map(Math.round),
      sparks: particles.map(({ age, position }) => [age, ...position.asArray()]),
    }));
  };

  /** An enemy straight ahead, after a quarter turn, and shields up */
  async function meetEnemy(others: Parameters<typeof start>[0] = {}): Promise<RunningGame> {
    const running = await start({ 66: [0, 0], ...others });
    warpTo(running, 66);
    await running.play(7.1);
    window.dispatchEvent(fakeEvent('keydown', { code: 'ArrowRight' }));
    await running.play(1.5);
    window.dispatchEvent(fakeEvent('keyup', { code: 'ArrowRight' }));
    running.press('Digit0');
    running.press('KeyF');
    running.uat.holdEnemy(0, [0, 0, -40]);
    running.uat.holdEnemy(1, [60, 0, -40]);
    do await running.play(1); while (running.state().effects.length > 0); // Until earlier shots are gone
    return running;
  }

  const kill = async (running: RunningGame) => {
    running.press('Space');
    await running.play(0.1);
    expect(running.state().effects).toEqual(['zylonTrail']);
    await running.play(0.7);
    expect(running.state().enemies).toHaveLength(1);
  };

  it('a kill explodes where the player saw the ship, and 300 frames later nothing is left', async () => {
    const running = await meetEnemy();
    await kill(running);
    expect(particles(running)).toMatchObject([{ name: 'explosion', at: [0, 0, -40] }]);
    await running.play(5);
    expect(running.state().effects).toEqual([]);
  });

  it('a hit on the shields makes a small one there, and the torpedo takes its trail with it', async () => {
    const running = await meetEnemy();
    const { shieldStrength } = running.state();
    running.uat.orderEnemyToFire(0);
    await running.play(0.1);
    expect(running.state().effects).toEqual(['humonTrail']);
    for (let i = 0; i < 150 && running.state().shieldStrength === shieldStrength; i++) await running.play(1 / 60);
    expect(running.state().shieldStrength).toBe(shieldStrength - 5);
    expect(running.state().effects).toEqual(['shieldExplosion']);
    await running.play(1.5);
    expect(running.state().effects).toEqual([]);
  });

  it('they stand still during a pause, although the picture is drawn', async () => {
    const running = await meetEnemy();
    await kill(running);
    running.press('Space');
    await running.play(0.2);
    running.uat.draw(true);
    await particlesAreDrawn(sceneOf(running));
    const before = particles(running);
    expect(before.map(({ name }) => name)).toEqual(['explosion', 'zylonTrail']);
    running.press('KeyP');
    const paused = particles(running);
    await running.play(3);
    expect(particles(running)).toEqual(paused);
    running.press('KeyP');
    await running.play(0.1);
    expect(particles(running)).not.toEqual(paused);
  });

  it('a warp leaves them behind', async () => {
    const running = await meetEnemy();
    await kill(running);
    running.press('Space');
    await running.play(0.1);
    expect(running.state().effects).toEqual(['explosion', 'zylonTrail']);
    warpTo(running, 67);
    expect(running.state().effects).toEqual([]);
    await running.play(8);
    expect(running.state().effects).toEqual([]);
  });

  it('the end of the game removes them', async () => {
    const running = await meetEnemy();
    await kill(running);
    running.press('Space');
    await running.play(0.1);
    expect(running.state().effects).toEqual(['explosion', 'zylonTrail']);
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(running.state()).toMatchObject({ effects: [], torpedoes: [] });
  });

  it('a torpedo that destroys the ship leaves no effects, even if an enemy dies in the same step', async () => {
    const running = await meetEnemy();
    running.press('KeyF'); // Down
    running.uat.holdEnemy(0, [0, 0, -12]);
    running.uat.orderEnemyToFire(0);
    do await running.play(0.016); while (!(running.state().torpedoes[0]?.position[2] >= -8.41));
    running.press('Space'); // Needs 6 steps to the enemy, and the other torpedo 6 more to the player
    await running.play(1);
    expect(running.end()).toContain('Humon Fire');
    expect(running.state().galaxy[66].ships).toBe(1);
    expect(running.state()).toMatchObject({ effects: [], torpedoes: [] });
  });

  it('a starbase goes up in eight explosions, but not the last one: that is the end', async () => {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(7.5);
    running.press('Space');
    await running.play(0.8);
    expect(running.state().station).toBeNull();
    expect(running.state().effects).toEqual(Array(8).fill('stationExplosion'));

    const last = await start({ 0: 'empty', 40: 'empty', 66: 'starbase', 90: 'empty', 127: 'empty' });
    warpTo(last, 66);
    await last.play(7.5);
    last.press('Space');
    await last.play(0.8);
    expect(last.end()).toContain('All is lost');
    expect(last.state().effects).toEqual([]);
  });
});

describe('The blur of a warp', () => {
  const blurred = ({ page }: RunningGame) => page.all().find(({ tag }) => tag === 'canvas')!.style.filter?.includes('blur') ?? false;

  it('lasts as long as the warp, in both views and with the map open', async () => {
    const running = await start();
    expect(blurred(running)).toBe(false);
    warpTo(running, 66);
    expect(blurred(running)).toBe(true);
    for (const code of ['KeyV', 'KeyG', 'KeyG']) {
      running.press(code);
      await running.play(1);
      expect(blurred(running)).toBe(true);
    }
    await running.play(3.2);
    expect(running.state().warping).toBe(false);
    expect(blurred(running)).toBe(false);
  });

  it('starts in the aft view too', async () => {
    const running = await start();
    running.press('KeyV');
    warpTo(running, 66);
    expect(blurred(running)).toBe(true);
  });

  it('never gets into the object viewer, because a warp refuses F10', async () => {
    const running = await start();
    warpTo(running, 66);
    running.sounds();
    running.press('F10');
    expect(running.shows('OBJECT VIEWER')).toBe(false);
    expect(running.state().paused).toBe(false);
    expect(running.sounds()).toEqual(['torpedo_fail']);
    await running.play(6.1);
    running.press('F10');
    expect(running.shows('OBJECT VIEWER')).toBe(true);
    expect(blurred(running)).toBe(false);
  });

  it('ends when the ship dies during the warp', async () => {
    const running = await start();
    warpTo(running, 66);
    await running.play(1);
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(blurred(running)).toBe(false);
  });

  it('ends with dispose()', async () => {
    const running = await start();
    warpTo(running, 66);
    games.splice(0);
    running.game.dispose();
    expect(blurred(running)).toBe(false);
  });
});

it('8 warps leave no more behind in the scene than one', async () => {
  const sectors = [66, 67, 68, 69, 70, 71, 72, 73, 74]; // An odd and an even one take turns
  const running = await start(Object.fromEntries(sectors.map((sector, i) => [sector, i % 2 ? 'starbase' : [0, 1, 2]])));
  const { scene } = (running.game as unknown as { ctx: { scene: Scene } }).ctx;
  const count = () => ({
    postProcesses: scene.postProcesses.length,
    onCameras: scene.cameras.flatMap((camera) => camera._postProcesses).length,
    renderTargets: scene.customRenderTargets.length,
    materials: scene.materials.length,
    textures: scene.textures.length,
    meshes: scene.meshes.length,
    nodes: scene.transformNodes.length,
  });
  const visited: ReturnType<typeof count>[] = [];
  for (const sector of sectors) {
    running.uat.setShip({ energyStore: 10000, shieldStrength: 100, shieldsAreUp: true });
    warpTo(running, sector);
    await running.play(7.1);
    visited.push(count());
  }
  expect(visited[0].materials).toBeGreaterThan(0);
  expect(visited.at(-1)).toEqual(visited[0]);
  expect(visited.at(-2)).toEqual(visited[1]);
});

it('the hum of the engine does not outlive the ship', async () => {
  const running = await start();
  await running.play(0.1);
  expect(FakeAudioContext.gainOf('ship_hum')).toBe(1);
  running.uat.setShip({ energyStore: 0 });
  await running.play(1.1); // It fades
  expect(FakeAudioContext.gainOf('ship_hum')).toBe(0);
});

it('the hum fades over a second when the ship stops, and when it flies on', async () => {
  const running = await start();
  const hum = () => FakeAudioContext.gainOf('ship_hum')!;
  await running.play(0.1);
  running.press('Digit7');
  await running.play(0.5);
  expect(hum()).toBe(1); // Not louder at a higher speed
  running.press('Digit0');
  await running.play(0.5);
  expect(hum()).toBeGreaterThan(0.4);
  expect(hum()).toBeLessThan(0.6);
  await running.play(0.6);
  expect(hum()).toBe(0);
  running.press('Digit3');
  await running.play(0.5);
  expect(hum()).toBeGreaterThan(0.4);
  expect(hum()).toBeLessThan(0.6);
  await running.play(0.6);
  expect(hum()).toBe(1);
});

describe('One AudioManager for all games', () => {
  /** Hum, rattle and alarm at once, while a repair begins */
  async function noisyGame(audio: AudioManager): Promise<RunningGame> {
    const running = await startGame({ 66: 'starbase' }, audio);
    warpTo(running, 66);
    await running.play(7.6);
    (running.game as unknown as { alertSystem: { activateAlert(text: string): void } }).alertSystem.activateAlert('SHIELD FAILURE!');
    await running.play(2.2);
    return running;
  }

  it('three games leave no more behind than one: nothing', async () => {
    const audio = new AudioManager();
    for (let i = 0; i < 3; i++) {
      const running = await noisyGame(audio);
      expect(FakeAudioContext.running()).toEqual(expect.arrayContaining(['alert', 'ship_hum', 'wopr']));
      running.game.dispose();
      expect(FakeAudioContext.running()).toEqual([]);
    }
    expect(FakeAudioContext.all.map(({ state }) => state)).toEqual(['running']);
  });

  it('a game that ends while it is paused leaves the sound on, and silent', async () => {
    const audio = new AudioManager();
    const running = await noisyGame(audio);
    running.press('KeyP');
    expect(FakeAudioContext.all[0].state).toBe('suspended');
    running.game.dispose();
    expect(audio.paused).toBe(false);
    expect(FakeAudioContext.all[0].state).toBe('running');
    expect(FakeAudioContext.running()).toEqual([]);
  });
});

describe('Loading', () => {
  const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);
  const serve = (broken: string, answer: () => Promise<unknown>) => {
    const server = vi.fn(async (url: string) => (url.endsWith(`/${broken}.mp3`) ? answer() : soundServer()(url)));
    vi.stubGlobal('fetch', server);
    return server;
  };
  const never = () => new Promise(() => {});
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => { warn.mockRestore(); });

  it('says how far it is, and ends without a file that never answers', async () => {
    serve('death', never);
    const { game, page, uat } = openGame(new AudioManager());
    await seconds(PATIENCE - 0.1);
    expect(uat.snapshot().playing).toBe(false);
    expect(pageShows(page, 'LOADING 74 / 75')).toBe(true);
    await seconds(0.2);
    expect(uat.snapshot().playing).toBe(true);
    expect(pageShows(page, 'LOADING')).toBe(false);
    expect(warn.mock.calls.flat().join()).toContain('death');
    game.dispose();
  });

  it('names a file that is missing, and starts at once', async () => {
    serve('death', async () => { throw new TypeError('Failed to fetch'); });
    await start();
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls.flat().join()).toContain('death');
  });

  it('does not wait for the music, but names it if it fails', async () => {
    let fail!: (error: Error) => void;
    serve('zylonHope', () => new Promise((_, reject) => { fail = reject; }));
    await start();
    expect(warn).not.toHaveBeenCalled();
    fail(new TypeError('Failed to fetch'));
    await seconds(0);
    expect(warn.mock.calls.flat().join()).toContain('zylonHope');
  });

  it('happens once: a second game shows nothing and asks for nothing but the models', async () => {
    const server = serve('death', never);
    const audio = new AudioManager();
    const first = openGame(audio);
    await seconds(PATIENCE + 1);
    first.game.dispose();
    server.mockClear();
    const second = openGame(audio);
    expect(pageShows(second.page, 'LOADING')).toBe(false);
    await seconds(0);
    expect(second.uat.snapshot().playing).toBe(true);
    expect(server.mock.calls.filter(([url]) => !url.endsWith('.glb'))).toEqual([]);
    second.game.dispose();
  });

  it('starts the hum as soon as a late file is there', async () => {
    let answer!: () => void;
    serve('ship_hum', async () => {
      await new Promise<void>((resolve) => { answer = resolve; });
      return soundServer()('audio/ship_hum.mp3');
    });
    const { game } = openGame(new AudioManager());
    await seconds(PATIENCE + 1);
    expect(FakeAudioContext.running()).toEqual([]);
    answer();
    await seconds(0);
    expect(FakeAudioContext.running()).toEqual(['ship_hum']);
    expect(FakeAudioContext.gainOf('ship_hum')).toBe(1);
    game.dispose();
  });

  it('gives the second game the hum that failed in the first', async () => {
    serve('ship_hum', async () => { throw new TypeError('Failed to fetch'); });
    const audio = new AudioManager();
    const first = openGame(audio);
    await seconds(1);
    expect(first.uat.snapshot().playing).toBe(true);
    first.game.dispose();
    // This time it comes, but after the game has started
    serve('ship_hum', async () => { await new Promise((resolve) => setTimeout(resolve, 2000)); return soundServer()('audio/ship_hum.mp3'); });
    const second = openGame(audio);
    await seconds(1);
    expect(second.uat.snapshot().playing).toBe(true);
    expect(FakeAudioContext.running()).toEqual([]);
    await seconds(2);
    expect(FakeAudioContext.running()).toEqual(['ship_hum']);
    second.game.dispose();
  });

  it('a game that is closed meanwhile never starts', async () => {
    serve('death', never);
    const { game, page, uat } = openGame(new AudioManager());
    await seconds(1);
    game.dispose();
    await seconds(PATIENCE);
    expect(uat.snapshot().playing).toBe(false);
    expect(FakeAudioContext.started).toEqual([]);
    expect(page.children.filter(({ tag }) => tag !== 'canvas')).toEqual([]);
  });
});

describe('A game that breaks while it is set up', () => {
  /** In this order. Private, and only this test needs to break them */
  const parts = ['setupAudio', 'setupScene', 'setupInput', 'setupUI', 'setupControls', 'setupPostProcessing', 'startGameLoop'];

  it.each(parts)('in %s: says so once, and leaves no sound, no element and no timer', async (part) => {
    const broken = new Error('broken');
    const spy = vi.spyOn(Game.prototype as unknown as Record<string, () => void>, part).mockImplementation(() => { throw broken; });
    const onFailure = vi.fn();
    const audio = new AudioManager();
    const { game, page } = openGame(audio, undefined, onFailure);
    await vi.advanceTimersByTimeAsync(100);
    spy.mockRestore();
    expect(onFailure.mock.calls).toEqual([[broken]]);
    game.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakeAudioContext.running()).toEqual([]);
    expect(page.children.map((e) => e.tag)).toEqual(['canvas']);
    expect(audio.paused).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('says nothing if it was left before', async () => {
    const onFailure = vi.fn();
    const { game } = openGame(new AudioManager(), undefined, onFailure);
    game.dispose();
    await vi.advanceTimersByTimeAsync(5000);
    expect(onFailure).not.toHaveBeenCalled();
  });
});

describe('The last flash', () => {
  const flash = ({ page }: RunningGame) => page.all().find((e: FakeElement) => e.className === 'final-flash');

  it('a victory flashes and does not sound like a death', async () => {
    const running = await start();
    running.sounds();
    running.uat.setGalaxy({ 0: 'starbase' });
    await running.play(0.05);
    expect(running.end()).toContain('Victory');
    expect(flash(running)!.style.opacity).toBe('0.25');
    expect(running.sounds()).not.toContain('death');
  });

  it('a defeat flashes too, with the last explosion', async () => {
    const running = await start();
    running.sounds();
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.05);
    expect(flash(running)!.style.opacity).toBe('0.25');
    expect(running.sounds()).toContain('death');
  });

  it('ends with the voice when the player does not wait for the result', async () => {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(6.1); // The voice names the sector
    expect(FakeAudioContext.running()).toContain('entering_sector');
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.6);
    running.game.skipEnding();
    expect(FakeAudioContext.running()).not.toEqual(expect.arrayContaining([expect.stringMatching(/entering|gamma|zero|three/)]));
    for (let i = 0; i < 30; i++) {
      expect(flash(running)!.style.opacity).toBe('0');
      await running.play(0.05);
    }
  });
});

describe('Joystick and touch buttons', () => {
  const find = ({ page }: RunningGame, text: string) => page.all().find((e) => e.tag === 'button' && e.textContent === text);
  const isShown = (running: RunningGame, text: string) => find(running, text) !== undefined && running.shows(text);
  const stick = () => (document.body as unknown as FakeElement).children.find(({ id }) => id === 'joystick-container')!;
  const tap = (running: RunningGame, text: string) => {
    if (!isShown(running, text)) throw new Error(`No button ${text}`);
    find(running, text)!.dispatchEvent(fakeEvent('pointerdown'));
  };
  /** What there is to touch */
  const shown = (running: RunningGame) => ({
    joystick: stick().style.display !== 'none',
    buttons: isShown(running, 'FIRE'),
    pause: isShown(running, 'PAUSE') || isShown(running, 'RESUME'),
  });
  const ALL = { joystick: true, buttons: true, pause: true };
  const NONE = { joystick: false, buttons: false, pause: false };
  const TOUCH = '(pointer: coarse)';
  const plugIn = (isIn: boolean) => {
    const gamepad = { mapping: 'standard', axes: [0, 0], buttons: [] };
    vi.stubGlobal('navigator', { getGamepads: () => (isIn ? [gamepad] : []) });
    window.dispatchEvent(fakeEvent(isIn ? 'gamepadconnected' : 'gamepaddisconnected', { gamepad }));
  };
  const hideTab = () => {
    for (const hidden of [true, false]) {
      Object.assign(document, { hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  };

  it('a mouse gets the joystick only, a finger everything, also if the screen changes hands', async () => {
    const running = await start();
    expect(shown(running)).toEqual({ joystick: true, buttons: false, pause: false });
    media.set(TOUCH);
    expect(shown(running)).toEqual(ALL);
    media.set();
    expect(shown(running)).toEqual({ joystick: true, buttons: false, pause: false });
  });

  it('a gamepad that connects ends the turn of the finger on the joystick, also after it is gone', async () => {
    media.set(TOUCH);
    const running = await start();
    const put = (type: string, clientX: number) => stick().dispatchEvent(fakeEvent(type, { pointerId: 1, clientX, clientY: 75 }));
    put('pointerdown', 150);
    const turning = running.state().rotation;
    await running.play(0.2);
    expect(running.state().rotation).not.toEqual(turning);
    plugIn(true);
    const { rotation } = running.state();
    await running.play(0.5);
    expect(running.state().rotation).toEqual(rotation);
    plugIn(false);
    put('pointermove', 0);
    await running.play(0.5);
    expect(running.state().rotation).toEqual(rotation);
  });

  it('are hidden in the viewer, and then as before', async () => {
    media.set(TOUCH);
    const running = await start();
    running.press('F10');
    expect(shown(running)).toEqual(NONE);
    running.press('Escape');
    expect(shown(running)).toEqual(ALL);
    plugIn(true);
    const before = shown(running);
    expect(before).toEqual(NONE);
    running.press('F10');
    running.press('Escape');
    expect(shown(running)).toEqual(before);
  });

  it('only PAUSE stays on the map, and all are back after it, by key or by warp', async () => {
    media.set(TOUCH);
    const running = await start();
    tap(running, 'MAP');
    expect(shown(running)).toEqual({ joystick: false, buttons: false, pause: true });
    running.click('CLOSE');
    expect(shown(running)).toEqual(ALL);
    warpTo(running, 66);
    expect(shown(running)).toEqual(ALL);
  });

  it('give way to a gamepad, also one that comes or goes on the map', async () => {
    media.set(TOUCH);
    const running = await start();
    running.press('KeyG');
    plugIn(true);
    running.press('KeyG');
    expect(shown(running)).toEqual(NONE);
    running.press('KeyG');
    plugIn(false);
    expect(shown(running).joystick).toBe(false);
    running.press('KeyG');
    expect(shown(running)).toEqual(ALL);
  });

  it('are gone at the end, with the map', async () => {
    media.set(TOUCH);
    const running = await start();
    running.press('KeyG');
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(shown(running)).toEqual(NONE);
    expect(running.shows('ENGAGE WARP')).toBe(false);
    plugIn(false);
    expect(shown(running)).toEqual(NONE);
  });

  it('PAUSE pauses and RESUME goes on', async () => {
    media.set(TOUCH);
    const running = await start();
    tap(running, 'PAUSE');
    expect(running.state().paused).toBe(true);
    tap(running, 'RESUME');
    expect(running.state().paused).toBe(false);
    expect(isShown(running, 'PAUSE')).toBe(true);
  });

  it.each(['with a mouse', 'with a gamepad'])('RESUME is there %s too, or a hidden tab would end the game for who has no keys', async (device) => {
    const running = await start();
    if (device === 'with a gamepad') plugIn(true);
    hideTab();
    tap(running, 'RESUME');
    expect(running.state().paused).toBe(false);
    expect(shown(running).pause).toBe(false);
  });

  it.each(['a hidden tab', 'P', 'the map', 'the viewer'])('%s lets go of the joystick: the ship never goes on turning', async (what) => {
    media.set(TOUCH);
    const running = await start();
    await running.play(0.1);
    stick().dispatchEvent(fakeEvent('pointerdown', { pointerId: 1, clientX: 150, clientY: 75 }));
    const before = running.state().rotation;
    await running.play(0.2);
    expect(running.state().rotation).not.toEqual(before);
    if (what === 'a hidden tab') hideTab();
    const [on, off] = { P: ['KeyP', 'KeyP'], 'the map': ['KeyG', 'KeyG'], 'the viewer': ['F10', 'Escape'] }[what] ?? ['', 'KeyP'];
    if (on) running.press(on);
    running.press(off);
    const { rotation, paused } = running.state();
    stick().dispatchEvent(fakeEvent('pointermove', { pointerId: 1, clientX: 140, clientY: 75 }));
    await running.play(0.2);
    expect(paused).toBe(false);
    expect(running.state().rotation).toEqual(rotation);
  });

  it('Start on a gamepad pauses and goes on', async () => {
    const running = await start();
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false }));
    vi.stubGlobal('navigator', { getGamepads: () => [{ mapping: 'standard', axes: [0, 0], buttons }] });
    const pressStart = async () => {
      buttons[9].pressed = true;
      await running.play(0.1);
      buttons[9].pressed = false;
      await running.play(0.1);
      return running.state().paused;
    };
    expect(await pressStart()).toBe(true);
    expect(await pressStart()).toBe(false);
  });
});

describe('The 3D map', () => {
  const canvases = ({ page }: RunningGame) => page.all().filter((e) => e.tag === 'canvas').length;

  it('comes first in every game, and what the player chooses stays when the map opens again', async () => {
    const first = await start();
    const without = canvases(first);
    first.press('KeyG');
    expect(canvases(first)).toBe(without + 1);
    first.sounds();
    first.click('2D');
    expect(first.sounds()).toEqual(['beep']);
    expect(canvases(first)).toBe(without);
    first.press('KeyG');
    first.press('KeyG');
    expect(canvases(first)).toBe(without);
    first.click('3D');
    first.press('KeyG');
    expect(canvases(first)).toBe(without);
    first.press('KeyG');
    expect(canvases(first)).toBe(without + 1);
    first.click('2D');
    const second = await start();
    second.press('KeyG');
    expect(canvases(second)).toBe(without + 1);
  });

  it('is drawn only while it is open', async () => {
    const running = await start();
    const render = vi.spyOn(GalacticMap3D.prototype, 'render');
    await running.play(0.1);
    expect(render).not.toHaveBeenCalled();
    running.press('KeyG');
    await running.play(0.1);
    expect(render).toHaveBeenCalled();
    running.click('2D');
    render.mockClear();
    await running.play(0.1);
    expect(render).not.toHaveBeenCalled();
    running.click('3D');
    running.press('KeyG');
    render.mockClear();
    await running.play(0.5);
    expect(render).not.toHaveBeenCalled();
    render.mockRestore();
  });

  it('opened and closed 20 times it leaves nothing behind, in the scene, on the page or on the window', async () => {
    const running = await start();
    const { scene } = (running.game as unknown as { ctx: { scene: Scene } }).ctx;
    const listen = vi.spyOn(window, 'addEventListener');
    const openAndClose = async () => {
      running.press('KeyG');
      await running.play(0.05);
      running.press('KeyG');
    };
    const count = () => [scene.meshes.length, scene.materials.length, scene.textures.length, running.page.all().length, vi.getTimerCount()];
    running.press('KeyG');
    running.press('KeyG');
    const before = count();
    for (let i = 0; i < 20; i++) await openAndClose();
    expect(count()).toEqual(before);
    expect(listen).not.toHaveBeenCalled();
  });
});

describe('Beeps', () => {
  it('ALL says "galactic map" without a beep, as allQuads() on iOS', async () => {
    const running = await start();
    running.press('KeyG');
    running.sounds();
    running.click('ALL');
    expect(running.sounds()).toEqual(['galacticMap']);
  });

  it('the quadrant buttons say the name, without a beep', async () => {
    const running = await start();
    running.press('KeyG');
    for (const [button, name] of [['ALPHA', 'AlphaSector'], ['BETA', 'BetaSector'], ['GAMMA', 'GammaSector'], ['DELTA', 'DeltaSector']]) {
      running.sounds();
      running.click(button);
      expect(running.sounds()).toEqual([name]);
    }
  });

  it('neither a change of the speed nor a warp beeps', async () => {
    const running = await start();
    running.sounds();
    for (let i = 0; i < 12; i++) window.dispatchEvent(fakeEvent('keydown', { code: 'Equal', repeat: i > 0 }));
    expect(running.state().speed).toBe(9);
    expect(running.sounds()).toEqual([]);
    running.press('Digit4');
    warpTo(running, 66);
    running.sounds();
    running.press('Digit7');
    await running.play(6.5);
    expect(running.state().speed).toBe(4);
    expect(running.sounds()).not.toContain('beep');
  });
});

it('when the energy runs out in a warp, nothing of the warp moves under the final flash', async () => {
  const running = await start({ 66: [0] });
  const sceneOf = ({ game }: RunningGame) => (game as unknown as { ctx: { scene: Scene } }).ctx.scene;
  const warpParts = () => sceneOf(running).meshes.filter(({ name, isVisible }) => /warp/i.test(name) && isVisible).length;
  warpTo(running, 66);
  await running.play(0.5);
  expect(warpParts()).toBeGreaterThan(3);
  running.uat.setShip({ energyStore: 0 });
  await running.play(0.1);
  expect(running.state().gameOver).toBe(true);
  expect(warpParts()).toBe(0);
});

describe('SHIELD FAILURE!', () => {
  /** In 66, just after the shields were destroyed by a hit */
  async function fail(others: Parameters<typeof start>[0] = {}): Promise<RunningGame> {
    const running = await start({ 66: [0], ...others });
    warpTo(running, 66);
    await running.play(7.1);
    running.press('Digit0');
    running.press('KeyF');
    running.uat.setShip({ shieldStrength: 5 });
    running.uat.holdEnemy(0, [0, 0, -30]);
    running.uat.orderEnemyToFire(0);
    for (let i = 0; i < 150 && running.state().shieldStrength > 0; i++) await running.play(1 / 60);
    expect(running.state().shieldsUp).toBe(false);
    return running;
  }
  const alerts = (running: RunningGame) => running.sounds().filter((name) => name === 'alert').length;

  it('comes with sparks, because the shields still stopped that torpedo', async () => {
    expect((await fail()).state().effects).toEqual(['shieldExplosion']);
  });

  it('sounds once, 2 seconds after the voice began to say so', async () => {
    const running = await fail();
    expect(running.sounds()).toContain('ShieldsFailure');
    await running.play(1.9);
    expect(alerts(running)).toBe(0);
    await running.play(8);
    expect(alerts(running)).toBe(1);
  });

  it('stands still in a pause', async () => {
    const running = await fail();
    await running.play(1);
    running.press('KeyP');
    running.sounds();
    await running.play(20);
    expect(running.sounds()).toEqual([]);
    running.press('KeyP');
    await running.play(0.9);
    expect(alerts(running)).toBe(0);
    await running.play(0.2);
    expect(alerts(running)).toBe(1);
  });

  it.each([
    ['a warp', (running: RunningGame) => warpTo(running, 67)],
    ['death', (running: RunningGame) => running.uat.setShip({ energyStore: 0 })],
    ['dispose()', (running: RunningGame) => {
      games.splice(0);
      running.game.dispose();
    }],
  ])('ends with %s', async (_, end) => {
    const running = await fail();
    await running.play(2.2);
    expect(FakeAudioContext.running()).toContain('alert');
    end(running);
    await running.play(0.05);
    expect(FakeAudioContext.running()).not.toContain('alert');
    running.sounds();
    await running.play(5);
    expect(alerts(running)).toBe(0);
  });

  it('ends with the repair', async () => {
    const running = await start({ 66: 'starbase' });
    warpTo(running, 66);
    await running.play(7.1);
    (running.game as unknown as { alertSystem: { activateAlert(text: string): void } }).alertSystem.activateAlert('SHIELD FAILURE!');
    await running.play(7.5);
    expect(alerts(running)).toBe(1);
    await running.play(1);
    running.sounds();
    await running.play(5);
    expect(alerts(running)).toBe(0);
  });
});

describe('The help', () => {
  it.each([
    [false, 'ahead', 'Down'], [true, 'ahead', 'Up'], [false, 'aft', 'Down'], [true, 'aft', 'Up'],
  ])('says where W turns the nose, with inverted axis %s, looking %s: %s', async (invertedAxis, view, nose) => {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ invertedAxis }), setItem: () => {} });
    const running = await start({ 66: [0] });
    warpTo(running, 66);
    await running.play(7.1);
    running.press('Digit0');
    if (view === 'aft') running.press('KeyV');
    running.press('KeyH');
    expect(running.shows(`W / \u2191        Nose ${nose}\n`)).toBe(true);
    running.uat.holdEnemy(0, [0, 0, -50]); // Ahead of the nose, also when the player looks back
    window.dispatchEvent(fakeEvent('keydown', { code: 'KeyW' }));
    await running.play(0.3);
    window.dispatchEvent(fakeEvent('keyup', { code: 'KeyW' }));
    // When the nose goes down, what was ahead of it goes up
    expect(Math.sign(running.state().enemies[0].position[1])).toBe(nose === 'Down' ? 1 : -1);
  });

  it('does not cover the end of the game, and H does not bring it back', async () => {
    const running = await start();
    running.press('KeyH');
    expect(running.shows('CONTROLS')).toBe(true);
    running.uat.setShip({ energyStore: 0 });
    await running.play(0.1);
    expect(running.end()).not.toBeNull();
    expect(running.shows('CONTROLS')).toBe(false);
    running.press('KeyH');
    expect(running.shows('CONTROLS')).toBe(false);
  });
});

describe('The energy at the end', () => {
  it('is shown as 0 after a warp that was too far', async () => {
    const running = await start();
    running.uat.setShip({ energyStore: 20 });
    await running.play(0.1);
    expect(running.shows('E:20')).toBe(true);
    warpTo(running, 127);
    await running.play(0.1);
    expect(running.end()).toContain('containment failure');
    expect(running.shows('E:0')).toBe(true);
  });

  it('and after the shot that took the last of it', async () => {
    const running = await start();
    running.uat.setShip({ energyStore: 1 });
    await running.play(0.1);
    running.press('Space');
    await running.play(0.1);
    expect(running.end()).toContain('containment failure');
    expect(running.shows('E:0')).toBe(true);
  });
});

it('when the last enemy of a sector and the player destroy each other, nothing says that all is clear', async () => {
  const running = await start({ 66: [0] });
  warpTo(running, 66);
  await running.play(7.1);
  running.press('Digit0');
  running.uat.holdEnemy(0, [0, 0, -12]);
  running.uat.orderEnemyToFire(0);
  do await running.play(0.016); while (!(running.state().torpedoes[0]?.position[2] >= -8.41));
  running.press('Space'); // Needs 6 steps to the enemy, and the other torpedo 6 more to the player
  running.sounds();
  await running.play(1);
  expect(running.end()).toContain('Humon Fire');
  expect(running.state().enemies).toEqual([]);
  const sounds = running.sounds();
  expect(sounds).toContain('death');
  expect(sounds).not.toContain('enemyAlert');
});

it('the end of a repair takes away its own message, but not a newer one', async () => {
  const running = await start({ 66: 'starbase' });
  warpTo(running, 66);
  await running.play(7 + 10);
  expect(running.shows('Repairs completed')).toBe(true);
  const { messages } = running.game as unknown as { messages: { show(text: string): unknown } };
  messages.show('News');
  await running.play(3);
  expect(running.shows('News')).toBe(true);
  expect(running.state().repairBeam).toBe(false);
});

it('a key that comes up while the object viewer is open does not go on turning the ship after it', async () => {
  const running = await start();
  window.dispatchEvent(fakeEvent('keydown', { code: 'ArrowRight' }));
  await running.play(0.2);
  running.press('F10');
  window.dispatchEvent(fakeEvent('keyup', { code: 'ArrowRight' }));
  running.press('Escape');
  await running.play(0.1);
  const { rotation } = running.state();
  expect(rotation[1]).not.toBe(0);
  await running.play(0.5);
  expect(running.state().rotation).toEqual(rotation);
});

it('nor does one that comes up unheard there, because Cmd is down on a Mac', async () => {
  const running = await start();
  window.dispatchEvent(fakeEvent('keydown', { code: 'KeyD' }));
  await running.play(0.2);
  running.press('F10');
  running.press('Escape'); // No keyup, and nobody heard Cmd: the viewer keeps all keys. The journey object-viewer presses it
  const { rotation, paused } = running.state();
  expect(paused).toBe(false);
  expect(rotation[1]).not.toBe(0);
  await running.play(0.5);
  expect(running.state().rotation).toEqual(rotation);
});

it.each([['Cadet', 1], ['Zylon Lord', 5]])('a warp costs as %s %i for each sector between', async (difficulty, each) => {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ difficulty }), setItem: () => {} });
  const running = await start();
  const before = running.state().energy;
  warpTo(running, 74);
  expect(running.state().energy).toBe(before - 10 * each);
});
