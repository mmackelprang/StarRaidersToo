import { describe, expect, it } from 'vitest';
import { BrowserFailed } from '../../uat/lib/outcome.mjs';
import { explain, openPage, playAll } from '../../uat/lib/pool.mjs';

const fakeBrowser = () => ({ alive: true, isConnected() { return this.alive; } });
const journeys = (...names) => names.map(name => ({ name }));
const stopped = (journey, error) => ({ name: journey.name, error });
const tick = () => new Promise(done => { setTimeout(done, 0); });

describe('playing the journeys', () => {
  it('plays each once, in order, on the browsers in turn', async () => {
    const browsers = [fakeBrowser(), fakeBrowser()];
    const played = [];
    const results = await playAll(journeys('a', 'b', 'c', 'd', 'e'), browsers, 3, async (browser, { name }) => {
      played.push([name, browsers.indexOf(browser)]);
      await tick();
      return { name };
    }, stopped);
    expect(played.slice(0, 3)).toEqual([['a', 0], ['b', 1], ['c', 0]]);
    expect(results.map(r => r.name).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('goes on with the other browser when one crashes', async () => {
    const browsers = [fakeBrowser(), fakeBrowser()];
    const results = await playAll(journeys('a', 'b', 'c', 'd'), browsers, 2, async (browser, { name }) => {
      await tick();
      if (name === 'a') {
        browser.alive = false;
        throw new Error('Target closed');
      }
      return { name };
    }, stopped);
    expect(results).toHaveLength(4);
    expect(results.find(r => r.name === 'a').error).toBeInstanceOf(BrowserFailed);
    expect(results.filter(r => r.error)).toHaveLength(1);
  });

  it('keeps what is known when none is left, and names what was never played', async () => {
    const results = await playAll(journeys('a', 'b', 'c'), [fakeBrowser()], 1, async (browser, { name }) => {
      if (name === 'b') browser.alive = false;
      if (name === 'b') throw new Error('Target closed');
      return { name };
    }, stopped);
    expect(results.map(r => [r.name, r.error instanceof BrowserFailed])).toEqual([['a', false], ['b', true], ['c', true]]);
  });

  it('an error of one journey costs only that one', async () => {
    const results = await playAll(journeys('a', 'b'), [fakeBrowser()], 1, async (_, { name }) => {
      if (name === 'a') throw new Error('Nothing happened for 60 s');
      return { name };
    }, stopped);
    expect(results).toMatchObject([{ name: 'a', error: { message: 'Nothing happened for 60 s' } }, { name: 'b' }]);
    expect(results[0].error).not.toBeInstanceOf(BrowserFailed);
  });
});

it('an error becomes a crash of the browser only if that is gone, which may show a moment later', async () => {
  const browser = fakeBrowser();
  const error = new Error('Target page, context or browser has been closed');
  setTimeout(() => { browser.alive = false; }, 20);
  expect(await explain(error, browser)).toBeInstanceOf(BrowserFailed);
  const bug = new Error('x is undefined');
  expect(await explain(bug, fakeBrowser())).toBe(bug);
});

it('does not wait for ever for a page of a browser that hangs', async () => {
  const hanging = { newContext: () => new Promise(() => {}) };
  await expect(openPage(hanging, {}, { stuckMs: 10 })).rejects.toThrow(BrowserFailed);
  const working = { newContext: async options => ({ newPage: async () => ({ options }) }) };
  expect(await openPage(working, { hasTouch: true })).toEqual({ options: { hasTouch: true } });
});
