import { BrowserFailed } from './outcome.mjs';
import { untilStuck } from './patience.mjs';

/** When a browser crashes, a journey may hear of it a moment before isConnected() does */
const CRASH_MS = 1000;

/** A browser that hangs gives no page and no error either */
export async function openPage(browser, options, patience) {
  try {
    return await untilStuck((async () => (await browser.newContext(options)).newPage())(), () => 0, patience);
  } catch (error) {
    throw new BrowserFailed(`The browser gave no page: ${error.message}`);
  }
}

/** The error itself, or a BrowserFailed if it came from a crash of the browser */
export async function explain(error, browser) {
  const mayBeCrash = /closed|crashed|disconnected/i.test(error?.message ?? '');
  for (const end = Date.now() + CRASH_MS; mayBeCrash && browser.isConnected() && Date.now() < end;) {
    await new Promise(done => { setTimeout(done, 50); });
  }
  return browser.isConnected() ? error : new BrowserFailed(`The browser crashed: ${error?.message ?? error}`);
}

/**
 * Plays every journey once, `jobs` at a time, spread over the browsers. When one crashes, the others go on.
 *
 * @param play (browser, journey) => result
 * @param stopped (journey, error) => result, for a journey that could not be played
 */
export async function playAll(journeys, browsers, jobs, play, stopped) {
  const queue = [...journeys];
  const results = [];
  await Promise.all(Array.from({ length: jobs }, async (_, i) => {
    for (let journey = queue.shift(); journey; journey = queue.shift()) {
      const own = browsers[i % browsers.length];
      const browser = own.isConnected() ? own : browsers.find(b => b.isConnected());
      if (!browser) {
        results.push(stopped(journey, new BrowserFailed('All browsers had crashed before its turn')));
        continue;
      }
      try {
        results.push(await play(browser, journey));
      } catch (error) {
        results.push(stopped(journey, await explain(error, browser)));
      }
    }
  }));
  return results;
}
