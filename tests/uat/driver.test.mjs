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
  const MISSING = ['ERR_CONNECTION_FAILED', 'ERR_CONNECTION_REFUSED', 'ERR_CONNECTION_TIMED_OUT', 'ERR_ADDRESS_UNREACHABLE',
    'ERR_NETWORK_CHANGED', 'ERR_SOCKET_NOT_CONNECTED', 'ERR_EMPTY_RESPONSE', 'ERR_TIMED_OUT'];

  /** A page that loads with this error, or whose requests fail as listed: [type of the file, error] */
  function loadingPage({ error, failed = [], hook = new Promise(() => {}) }) {
    const listeners = new Set();
    const load = async () => {
      for (const [type, errorText] of failed) {
        for (const tell of listeners) tell({ resourceType: () => type, failure: () => ({ errorText }), url: () => 'http://127.0.0.1:1/file' });
      }
      if (error) throw new Error(error);
    };
    const page = {
      clock: { install: async () => {}, pauseAt: async () => {} },
      addInitScript: async () => {},
      goto: load,
      reload: load,
      evaluate: async () => ({}),
      waitForFunction: () => hook,
      on: (_, listener) => listeners.add(listener),
      off: (_, listener) => listeners.delete(listener),
    };
    return { game: new Game(page, { name: 'test' }), listeners };
  }

  describe.each(['open', 'reload'])('%s()', method => {
    it.each(MISSING)('tells %s from a fault of the game, for the page and for its scripts', async code => {
      for (const broken of [{ error: `page.goto: net::${code} at http://127.0.0.1:1/` }, { failed: [['script', `net::${code}`]] }]) {
        const { game, listeners } = loadingPage(broken);
        const attempt = game[method]();
        await expect(attempt).rejects.toBeInstanceOf(PageNotLoaded);
        await expect(attempt).rejects.toThrow(code);
        expect(listeners.size).toBe(0);
      }
    });

    it('leaves everything else to the game', async () => {
      // It may hang while it loads, or go to another address
      for (const error of ['page.goto: Timeout 30000ms exceeded.', 'page.goto: net::ERR_ABORTED']) {
        await expect(loadingPage({ error }).game[method]()).rejects.not.toBeInstanceOf(PageNotLoaded);
      }
      // A script that is not there (404) fails no request, and the game never starts
      const hook = Promise.reject(new Error('page.waitForFunction: Timeout 30000ms exceeded.'));
      await expect(loadingPage({ failed: [['script', 'net::ERR_ABORTED']], hook }).game[method]()).rejects.not.toBeInstanceOf(PageNotLoaded);
    });

    it('goes on without a picture or a sound', async () => {
      const { game, listeners } = loadingPage({ failed: [['image', 'net::ERR_CONNECTION_FAILED']], hook: Promise.resolve() });
      await expect(game[method]()).resolves.toEqual({});
      expect(listeners.size).toBe(0);
    });
  });
});
