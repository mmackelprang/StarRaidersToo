import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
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
});
