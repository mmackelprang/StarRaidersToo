import { describe, it, expect, afterEach, vi } from 'vitest';
import { FRAME_MS, Game } from '../../uat/driver.mjs';
import { PageNotLoaded } from '../../uat/lib/outcome.mjs';

afterEach(() => { vi.unstubAllGlobals(); });

/** The driver on a page that only counts: frames of 16 ms, and steps of 1/60 s unless it is paused */
function setUp({ paused = false } = {}) {
  const page = { drawing: true, steps: 0, waiting: 0, /** Was it drawn? One entry for each frame */ frames: [], breaksAt: Infinity };
  vi.stubGlobal('window', {
    __uat: {
      draw: on => { page.drawing = on; },
      steps: () => (paused ? null : page.steps),
      snapshot: () => ({}),
    },
  });
  const game = new Game({
    evaluate: async (work, argument) => work(argument),
    clock: {
      runFor: async ms => {
        for (let t = 0; t < ms; t += FRAME_MS) {
          if (page.frames.length >= page.breaksAt) throw new Error('The page is gone');
          page.frames.push(page.drawing);
          page.waiting += paused ? 0 : (FRAME_MS * 60) / 1000;
          const full = Math.floor(page.waiting + 1e-6);
          page.waiting -= full;
          page.steps += full;
        }
      },
    },
  }, { name: 'test' });
  return { game, page };
}

const lengths = [1, 2, 3, 30, ...Array.from({ length: 12 }, (_, i) => 49 + i), 100, 300];

describe('step()', () => {
  it.each(lengths)('%i steps while the game runs: exactly these, and the last frame is drawn', async steps => {
    const { game, page } = setUp();
    await game.step(steps);
    expect(page.steps).toBe(steps);
    expect(page.frames.at(-1)).toBe(true);
    expect(page.drawing).toBe(true);
  });

  it.each(lengths)('%i steps while it is paused: their time passes, and the last frame is drawn', async steps => {
    const { game, page } = setUp({ paused: true });
    await game.step(steps);
    expect(page.drawing).toBe(true);
    expect(page.frames.at(-1)).toBe(true);
    expect(Math.abs(page.frames.length * FRAME_MS - (steps * 1000) / 60)).toBeLessThanOrEqual(FRAME_MS);
  });

  it('draws only the last few of many frames', async () => {
    const { game, page } = setUp();
    await game.step(300);
    expect(page.frames.filter(Boolean).length).toBeLessThanOrEqual(3);
  });
});

it.each([['step', 60], ['wait', 1]])('%s() leaves drawing on when it breaks off, and tells why', async (method, length) => {
  const { game, page } = setUp();
  page.breaksAt = 5;
  await expect(game[method](length)).rejects.toThrow('The page is gone');
  expect(page.drawing).toBe(true);
});

describe('loading the page', () => {
  /** A page on which every attempt to load it ends with this error */
  const brokenPage = message => {
    const load = async () => { throw new Error(message); };
    return new Game({ clock: { install: async () => {} }, addInitScript: async () => {}, goto: load, reload: load }, { name: 'test' });
  };

  it.each(['open', 'reload'])('%s() tells a missing connection from a fault of the game', async method => {
    for (const code of ['ERR_CONNECTION_FAILED', 'ERR_CONNECTION_REFUSED', 'ERR_ADDRESS_UNREACHABLE', 'ERR_NETWORK_CHANGED']) {
      const attempt = brokenPage(`page.goto: net::${code} at http://127.0.0.1:1/`)[method]();
      await expect(attempt).rejects.toBeInstanceOf(PageNotLoaded);
      await expect(attempt).rejects.toThrow(code);
    }
    // The game may hang while it loads, or go to another address
    for (const message of ['page.goto: Timeout 30000ms exceeded.', 'page.goto: net::ERR_ABORTED']) {
      await expect(brokenPage(message)[method]()).rejects.not.toBeInstanceOf(PageNotLoaded);
    }
  });
});
