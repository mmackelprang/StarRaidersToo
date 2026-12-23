/**
 * UAT suite: plays the journeys in uat/journeys against the real game in a real browser.
 *
 *   npm run uat                        everything
 *   npm run uat -- --only warp,kill    some journeys
 *   npm run uat -- --seed 42           other randomness
 *   npm run uat -- --jobs 2            fewer pages at once (default 6)
 *   npm run uat -- --browsers 1        all of them in one browser (default 3)
 *
 * Exit code: 0 all passed (known failures allowed), 1 something needs attention,
 * 2 the suite could not run, a browser crashed, or a journey could not load its page.
 */

import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright';
import { Game } from './driver.mjs';
import { KNOWN_FAILURES } from './known-failures.mjs';
import { createNetLog } from './lib/net-log.mjs';
import { BrowserFailed, errorsOfTheGame, exitCode, isFromDevServer, judge, PageNotLoaded } from './lib/outcome.mjs';
import { untilStuck } from './lib/patience.mjs';
import { explain, playAll } from './lib/pool.mjs';
import { markdown } from './lib/report.mjs';
import { startServer } from './lib/server.mjs';
import { createWebGlLog } from './lib/webgl.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const RESULTS = join(ROOT, 'uat', 'results');
const NO_ERRORS = 'the page reports no errors';
const NO_WEBGL_ERRORS = 'WebGL reports no errors';
const NO_OUTSIDE = 'the game loads nothing from other servers';

/** A page stuck in an endless loop never answers, not even to close: give up on it after a while */
const orGiveUp = promise => {
  let timer;
  const patience = new Promise(done => { timer = setTimeout(done, 3000); });
  return Promise.race([promise.catch(() => {}), patience]).finally(() => clearTimeout(timer));
};

async function loadJourneys({ only }) {
  const files = (await readdir(join(ROOT, 'uat', 'journeys'))).filter(f => f.endsWith('.mjs')).sort();
  const all = await Promise.all(files.map(f => import(`./journeys/${f}`)));
  const names = all.map(j => j.name);
  const wanted = only?.split(',');
  const unknown = [...(wanted ?? []), ...Object.keys(KNOWN_FAILURES)].filter(n => !names.includes(n));
  if (unknown.length) throw new Error(`No journey named ${unknown.join(', ')}. Journeys: ${names.join(', ')}`);
  return all.filter(j => !wanted || wanted.includes(j.name));
}

/** A browser that hangs gives no page and no error either */
async function openPage(browser, options) {
  try {
    return await untilStuck((async () => (await browser.newContext(options)).newPage())(), () => 0);
  } catch (error) {
    throw new BrowserFailed(`The browser gave no page: ${error.message}`);
  }
}

/** The result of a journey that never had a page */
const notPlayed = (seed, { name }, error) => ({
  name,
  seed,
  seconds: 0,
  ...judge([], {}, error),
  pageNotLoaded: false,
  browserFailed: error instanceof BrowserFailed,
  error: error.stack ?? String(error),
  screenshots: [],
  repeatedTaps: 0,
  webGlWarnings: [],
});

async function runJourney(browser, url, journey, seed) {
  const started = performance.now();
  const page = await openPage(browser, { viewport: { width: 960, height: 540 }, ...journey.context });
  const game = new Game(page, { url, seed, name: journey.name, resultsDir: RESULTS });
  const { pageErrors, outsideRequests } = game;
  const webGl = createWebGlLog();
  page.on('pageerror', e => pageErrors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !isFromDevServer(m.text()) && !m.text().includes('ERR_BLOCKED_BY_CLIENT')) pageErrors.push(m.text());
    if (m.type() === 'warning') webGl.add(m.text());
  });
  // The suite must work without a network, and a game that needs one should not go unnoticed
  await page.route(address => /^https?:$/.test(address.protocol) && address.origin !== new URL(url).origin, route => {
    outsideRequests.push(route.request().url());
    return route.abort('blockedbyclient');
  });
  let error = null;
  try {
    await untilStuck(journey.run(game), () => `${game.played} ${game.checks.length}`);
  } catch (e) {
    error = await explain(e, browser);
  }
  if (!error && game.checks.length === 0) error = new Error('The journey checked nothing');

  const known = KNOWN_FAILURES[journey.name] ?? {};
  const pageNotLoaded = error instanceof PageNotLoaded;
  const browserFailed = error instanceof BrowserFailed;
  const surprised = error || game.checks.some(c => c.status === 'fail' && !known[c.label]);
  if (surprised && !pageNotLoaded && !browserFailed) await orGiveUp(game.screenshot('failed'));
  const errors = errorsOfTheGame(pageErrors, error);
  // Without a page there was nothing to check, and a crash may have come before what it would have reported
  if (!(pageNotLoaded || browserFailed) || game.checks.length > 0 || errors.length > 0) {
    game.expect(NO_ERRORS, errors.length === 0, errors.slice(0, 5));
    game.expect(NO_WEBGL_ERRORS, webGl.errors().length === 0, webGl.errors().slice(0, 5));
    game.expect(NO_OUTSIDE, outsideRequests.length === 0, outsideRequests.slice(0, 5));
  }
  await orGiveUp(page.context().close());

  return {
    name: journey.name,
    seed,
    seconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    ...judge(game.checks, known, error),
    pageNotLoaded,
    browserFailed,
    error: error && (error.stack ?? String(error)),
    screenshots: game.screenshots,
    repeatedTaps: game.repeatedTaps,
    webGlWarnings: webGl.warnings(),
  };
}

async function main() {
  // Before anything can go wrong: a run that cannot start must not leave an older report behind
  await rm(RESULTS, { recursive: true, force: true });
  await mkdir(RESULTS, { recursive: true });

  const { values: options } = parseArgs({
    options: {
      only: { type: 'string' },
      jobs: { type: 'string', default: '6' },
      browsers: { type: 'string', default: '3' },
      seed: { type: 'string', default: '7' },
    },
  });
  const jobs = Number(options.jobs);
  const browsers = Number(options.browsers);
  const seed = Number(options.seed);
  if (!Number.isInteger(jobs) || jobs < 1) throw new Error(`--jobs needs a number from 1, got ${options.jobs}`);
  if (!Number.isInteger(browsers) || browsers < 1) throw new Error(`--browsers needs a number from 1, got ${options.browsers}`);
  if (!Number.isInteger(seed) || seed < 0) throw new Error(`--seed needs a whole number, got ${options.seed}`);

  const started = performance.now();
  const queue = (await loadJourneys(options)).sort((a, b) => (b.slow ?? 0) - (a.slow ?? 0));
  const server = await startServer(ROOT);
  // All pages of one browser are drawn by one process, so a second browser draws while the first one does
  const opened = [];
  let results = [];
  try {
    for (let i = 0; i < Math.min(browsers, jobs, queue.length); i++) {
      const netLog = await createNetLog();
      opened.push({ netLog });
      opened[i].browser = await chromium.launch({ args: netLog.browserArgs });
    }
    const say = result => {
      console.log(`${result.status.toUpperCase().padEnd(16)} ${result.name} (${result.seconds} s)`);
      return result;
    };
    results = await playAll(queue, opened.map(o => o.browser), jobs,
      async (browser, journey) => say(await runJourney(browser, server.url, journey, seed)),
      (journey, error) => say(notPlayed(seed, journey, error)));
  } finally {
    for (const [i, { browser, netLog }] of opened.entries()) {
      await orGiveUp(browser?.close() ?? Promise.resolve());
      const isNeeded = results.some(r => r.pageNotLoaded);
      await netLog.close({ keepAs: isNeeded ? join(RESULTS, `net-log-${i + 1}.json`) : undefined });
    }
    await server.close();
  }

  results.sort((a, b) => a.name.localeCompare(b.name));
  const report = {
    date: new Date().toISOString(),
    filters: { only: options.only ?? null, seed: seed === 7 ? null : seed },
    seconds: Number(((performance.now() - started) / 1000).toFixed(1)),
    exitCode: exitCode(results.map(r => r.status), results.some(r => r.browserFailed)),
    journeys: results,
  };
  await writeFile(join(RESULTS, 'report.json'), JSON.stringify(report, null, 2));
  await writeFile(join(RESULTS, 'report.md'), markdown(report));

  for (const { name, error, checks } of results) {
    for (const c of checks.filter(c => ['fail', 'not checked', 'unexpected pass'].includes(c.status))) {
      console.log(`\n${name}: ${c.status}: ${c.label}\n  ${c.because ?? c.detail ?? ''}`);
    }
    if (error) console.log(`\n${name}: stopped early: ${error}`);
  }
  if (results.some(r => r.pageNotLoaded)) console.log('\nA page could not be loaded. What the browser tried: uat/results/net-log-1.json and so on, one for each browser');
  console.log(`\n${results.length} journeys in ${report.seconds} s. Report: uat/results/report.md`);
  return report.exitCode;
}

main().then(
  code => { process.exitCode = code; },
  error => {
    console.error(`UAT did not run: ${error.stack ?? error}`);
    process.exitCode = 2;
  },
);
