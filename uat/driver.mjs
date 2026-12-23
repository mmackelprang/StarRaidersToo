/**
 * Plays the game in a real browser page: real key presses and clicks, a stepped clock and seeded
 * randomness. Journeys use only this class.
 *
 * The clock is Playwright's. It drives timers, animation frames and performance.now(), so seven
 * seconds of warp take as long as the browser needs to draw them, and nothing depends on how busy
 * the computer is.
 */

import { join } from 'node:path';
import { isNoConnection, PageNotLoaded } from './lib/outcome.mjs';
import { countListeners, installEar, seedRandom } from './lib/page-setup.mjs';

/** Time between two animation frames of the stepped clock */
export const FRAME_MS = 16;
/** The game counts in steps of this length, a little longer than a frame */
const STEP_MS = 1000 / 60;
/** Fractions of a step add up to almost, but not exactly, a whole one */
const ROUNDING = 1e-6;
const SETTINGS_KEY = 'starRaidersToo_settings';

export const SCOUT = 0;
export const FIGHTER = 1;
export const DESTROYER = 2;
/** Where every game starts */
export const HOME = 64;

/** A galaxy in which nothing ends the game by itself: four far starbases and one far enemy */
export const QUIET_GALAXY = { 0: 'starbase', 40: 'starbase', 90: 'starbase', 127: 'starbase', 110: [SCOUT] };

export class Game {
  checks = [];
  screenshots = [];
  /** Errors that the page reported */
  pageErrors = [];
  /** Addresses outside the test server that the page asked for */
  outsideRequests = [];
  /** Taps that the browser lost, see tap() */
  repeatedTaps = 0;
  /** Milliseconds played since the journey began. The runner uses it to notice a hang */
  played = 0;

  constructor(page, { url, seed, name, resultsDir }) {
    Object.assign(this, { page, url, seed, name, resultsDir });
  }

  // --- Starting ---

  /** Load the page and stop its clock. `settings` are what an earlier visit would have saved */
  async open({ settings } = {}) {
    await this.page.clock.install({ time: 0 });
    await this.page.addInitScript(seedRandom, this.seed);
    await this.page.addInitScript(installEar);
    await this.page.addInitScript(countListeners);
    if (settings) {
      await this.page.addInitScript(([key, value]) => {
        if (!localStorage.getItem(key)) localStorage.setItem(key, value);
      }, [SETTINGS_KEY, JSON.stringify(settings)]);
    }
    await this.#load(() => this.page.goto(`${this.url}?uat`));
    await this.page.clock.pauseAt(60_000);
    return this.state();
  }

  /** Load the page again, as a player does. Its clock stays stopped */
  async reload() {
    await this.#load(() => this.page.reload());
    return this.state();
  }

  /** Until the game is there. Without a connection for the page or one of its scripts it will never be */
  async #load(go) {
    let onFailed;
    const scriptMissing = new Promise((_, reject) => {
      onFailed = request => {
        const why = request.failure()?.errorText ?? '';
        if (request.resourceType() === 'script' && isNoConnection(why)) reject(new PageNotLoaded(`${why} at ${request.url()}`));
      };
    });
    this.page.on('requestfailed', onFailed);
    try {
      await Promise.race([scriptMissing, go().then(() => this.page.waitForFunction(() => window.__uat))]);
    } catch (error) {
      // A page that hangs or answers with an error may be a fault of the game
      if (error instanceof PageNotLoaded || !isNoConnection(error.message)) throw error;
      throw new PageNotLoaded(error.message, { cause: error });
    } finally {
      this.page.off('requestfailed', onFailed);
    }
  }

  /** From a fresh page into a game, the way a player does it. Difficulty as the menu names it */
  async start({ difficulty = 'Cadet', invertedAxis = false, galaxy = QUIET_GALAXY } = {}) {
    await this.open({ settings: { prologueEnabled: false, invertedAxis, difficulty } });
    await this.click('START GAME');
    return this.enterGame(galaxy);
  }

  /** After something asked for a game: wait until it runs, then lay out the galaxy */
  async enterGame(galaxy = QUIET_GALAXY) {
    await this.wait(1.1); // Fade out
    await this.page.waitForFunction(() => window.__uat.snapshot().playing, null, { timeout: 60_000 });
    await this.wait(1); // Fade in. Only now, because wait() cannot stop a game from drawing that is not there yet
    if (galaxy) await this.setGalaxy(galaxy);
    return this.step(2);
  }

  /**
   * Warp to a sector as a player does: open the map, choose the target, press Enter, arrive.
   * The journey 'warp' looks at the tunnel.
   */
  async warpTo(sector) {
    await this.engageWarp(sector);
    const state = await this.wait(7.2);
    if (state.sector !== sector) throw new Error(`The warp to ${sector} ended in ${state.sector}`);
    return state;
  }

  async engageWarp(sector) {
    await this.press('g');
    await this.chooseSector(sector);
    return this.press('Enter');
  }

  /** The galactic map opens in 3D the first time. Swap to the flat one, as a player does, unless it is there already */
  async useFlatMap() {
    const button = this.page.getByRole('button', { name: '2D' });
    if (await button.isVisible()) await button.click();
    return this.step(1);
  }

  /** Click a sector on the open galactic map, on the flat one */
  async chooseSector(sector) {
    await this.useFlatMap();
    await this.page.locator('.classic-map > div').nth(sector).click();
    return this.step(1);
  }

  // --- Playing. Each of these returns the state afterwards ---

  /** Tap a key, by the names Playwright uses */
  async press(key) {
    await this.page.keyboard.down(key);
    await this.step(1);
    await this.page.keyboard.up(key);
    return this.step(1);
  }

  async hold(key, steps) {
    await this.page.keyboard.down(key);
    await this.step(steps);
    await this.page.keyboard.up(key);
    return this.state();
  }

  /** Change the size of the window. The browser tells the page a moment later, on its own clock */
  async resize(size) {
    await this.page.evaluate(() => {
      window.__resized = new Promise(told => { window.addEventListener('resize', told, { once: true }); });
    });
    await this.page.setViewportSize(size);
    await this.page.evaluate(async () => { await window.__resized; });
    return this.state();
  }

  /** Click the button that shows this text */
  async click(text) {
    await this.page.getByRole('button', { name: text }).click({ timeout: 10_000 });
    return this.state();
  }

  /** Tap the middle of the button with this name, or of an element. Other fingers stay where they are */
  async tap(what) {
    const element = what instanceof RegExp ? this.page.getByRole('button', { name: what }) : what;
    await element.waitFor({ timeout: 10_000 });
    if (!await this.#tapOnce(element)) {
      this.repeatedTaps += 1; // For the report. Many of them would mean that the game loses taps, not the browser
      await this.#tapOnce(element);
    }
    return this.state();
  }

  /**
   * Returns false if the browser lost the tap. On a busy computer Chrome now and then gives the page the whole touch,
   * but makes no click of it, nor any other event of a mouse. A person taps again then. If a click came, or if the page
   * itself took the touch, the tap counts, whatever the game made of it
   */
  async #tapOnce(element) {
    const others = this.#fingers;
    await this.page.evaluate(() => {
      window.__tapEnded = false;
      const end = () => { window.__tapEnded = true; };
      for (const type of ['mousedown', 'click']) window.addEventListener(type, end, { capture: true, once: true });
      for (const type of ['pointerdown', 'touchstart']) {
        window.addEventListener(type, event => { if (event.defaultPrevented) end(); }, { once: true });
      }
    });
    await this.fingers({ ...others, tap: await this.middleOf(element) });
    await this.fingers(others);
    return this.page.waitForFunction(() => window.__tapEnded, null, { timeout: 1000 }).then(() => true, () => false);
  }

  /** The middle of an element, for fingers() */
  async middleOf(locator) {
    const box = await locator.boundingBox();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  /**
   * All fingers that are on the screen now: { thumb: { x, y } }. One that is new touches the screen, one that is
   * elsewhere has moved, and one that is missing is lifted. Playwright itself has only one finger.
   */
  async fingers(places) {
    const before = this.#fingers;
    this.#fingers = places;
    const ids = Object.keys(places);
    const lifted = Object.keys(before).filter(id => !places[id]);
    const moved = ids.filter(id => before[id] && (before[id].x !== places[id].x || before[id].y !== places[id].y));
    if (lifted.length) await this.#touch('touchEnd', lifted, before);
    if (moved.length) await this.#touch('touchMove', moved, places);
    if (ids.some(id => !before[id])) await this.#touch('touchStart', ids, places);
    return this.step(1);
  }

  /** The system takes the fingers away, for example for a call */
  async cancelTouch() {
    this.#fingers = {};
    await this.#touch('touchCancel', [], {});
    return this.step(1);
  }

  async #touch(type, ids, places) {
    const touchPoints = ids.map(id => ({ ...places[id], id: this.#idOf(id) }));
    await (await this.#devTools()).send('Input.dispatchTouchEvent', { type, touchPoints });
  }

  #fingers = {};
  #fingerIds = [];

  #idOf(finger) {
    if (!this.#fingerIds.includes(finger)) this.#fingerIds.push(finger);
    return this.#fingerIds.indexOf(finger);
  }

  #session;
  #devTools() {
    this.#session ??= this.page.context().newCDPSession(this.page);
    return this.#session;
  }

  /** A notch and rounded corners: how much of each edge the screen does not show, in pixels */
  async setNotch(insets) {
    await (await this.#devTools()).send('Emulation.setSafeAreaInsetsOverride', { insets });
    return this.step(1);
  }

  /**
   * Let the game play so many steps of 1/60 s, however many frames that takes. Only the last frames are drawn.
   * While it plays none, because it is paused or there is no game, it is the time of these steps that passes.
   */
  async step(steps = 1) {
    let left = steps;
    let last = await this.#stepsPlayed();
    const playFrames = async frames => {
      await this.#play(frames * FRAME_MS);
      const now = await this.#stepsPlayed();
      if (now === null || last === null) left -= (frames * FRAME_MS) / STEP_MS;
      else left -= now < last ? now : now - last; // Fewer than before: this is another game
      last = now;
    };
    if (left > 2) {
      await this.#withoutDrawing(async () => {
        // Never more frames than leave 2 steps. In pieces, as in wait()
        while (left > 2) await playFrames(Math.max(1, Math.min(60, Math.floor(((left - 2) * STEP_MS) / FRAME_MS))));
      });
    }
    do await playFrames(1); while (left > ROUNDING);
    return this.state();
  }

  /** Drawing is on again afterwards, whatever happens */
  async #withoutDrawing(work) {
    const draw = on => this.page.evaluate(o => window.__uat.draw(o), on);
    try {
      await draw(false);
      await work();
    } catch (error) {
      await draw(true).catch(() => {}); // The first error says more
      throw error;
    }
    await draw(true);
  }

  async #stepsPlayed() {
    return this.page.evaluate(() => window.__uat.steps());
  }

  /** Let so many frames pass and draw every one, for those who watch the picture. step() draws only the last ones */
  async drawFrames(frames) {
    for (let left = frames; left > 0; left -= 10) await this.#play(Math.min(left, 10) * FRAME_MS);
    return this.state();
  }

  /** Let the game go on for some seconds of its own time. Every frame is played, only the last one is drawn */
  async wait(seconds) {
    const total = Math.round(seconds * 1000);
    await this.#withoutDrawing(async () => {
      // In pieces, so that the runner sees progress on a slow computer
      for (let left = total - FRAME_MS; left > 0; left -= 1000) await this.#play(Math.min(left, 1000));
    });
    await this.#play(Math.min(total, FRAME_MS));
    return this.state();
  }

  /**
   * Wait for the detailed models of ships and station. They come in the background, which takes real time and
   * needs the clock of the page now and then
   */
  async modelsLoaded(patience = 60_000) {
    for (const end = performance.now() + patience; performance.now() < end; await this.page.waitForTimeout(50)) {
      const state = await this.step(1);
      if (state.modelsLoaded.length === 4) return state;
    }
    throw new Error(`After ${patience / 1000} seconds only these models are there: ${(await this.state()).modelsLoaded}`);
  }

  async #play(ms) {
    await this.page.clock.runFor(ms);
    this.played += ms;
  }

  /** Step until the condition holds. Returns that state, or null after maxSteps */
  async until(condition, maxSteps, every = 1) {
    let state = await this.state();
    for (let f = 0; f < maxSteps && !condition(state); f += every) state = await this.step(every);
    return condition(state) ? state : null;
  }

  async state() {
    return this.page.evaluate(() => window.__uat.snapshot());
  }

  /** A standard gamepad. The browser API is simulated: { axes: [x, y], buttons: [0, 7] } */
  async gamepad(pad) {
    await this.page.evaluate(p => {
      const buttons = Array.from({ length: 17 }, (_, i) => ({ pressed: p.buttons?.includes(i) ?? false }));
      const gamepad = { id: 'UAT pad (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: p.axes ?? [0, 0], buttons };
      const isNew = !window.__pad;
      window.__pad = gamepad;
      navigator.getGamepads = () => [window.__pad];
      if (isNew) window.dispatchEvent(Object.assign(new Event('gamepadconnected'), { gamepad }));
    }, pad);
  }

  async unplugGamepad() {
    await this.page.evaluate(() => {
      const gamepad = window.__pad;
      window.__pad = null;
      window.dispatchEvent(Object.assign(new Event('gamepaddisconnected'), { gamepad }));
    });
  }

  // --- Arranging a situation. Never for the behaviour under test ---

  async setShip(fields) {
    await this.page.evaluate(f => window.__uat.setShip(f), fields);
  }

  async setGalaxy(sectors) {
    await this.page.evaluate(s => window.__uat.setGalaxy(s), sectors);
  }

  /** Send the fleet in one sector to the starbase in another. Then it moves and attacks at the pace of the game */
  async beginRaid(fleet, starbase) {
    await this.page.evaluate(([f, s]) => window.__uat.beginRaid(f, s), [fleet, starbase]);
  }

  /** Put an enemy at a place as the player sees it ([x, y, z], z negative is ahead). At speed 0 it stays there */
  async holdEnemy(index, position) {
    await this.page.evaluate(([i, p]) => window.__uat.holdEnemy(i, p), [index, position]);
  }

  async orderEnemyToFire(index = 0) {
    await this.page.evaluate(i => window.__uat.orderEnemyToFire(i), index);
  }

  /** Hide the tab or show it again. Only the browser can really do it, so this says that it did */
  async hideTab(hidden) {
    await this.page.evaluate(h => {
      Object.defineProperty(document, 'hidden', { value: h, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  }

  // --- Looking and listening ---

  /** Is this text on the screen, and not hidden? */
  async shows(text) {
    const found = this.page.getByText(text);
    for (let i = 0, n = await found.count(); i < n; i++) if (await found.nth(i).isVisible()) return true;
    return false;
  }

  /** The line about an attack on a starbase, or '' if there is none. shows() would also find the words for screen readers */
  async raidLine() {
    const line = this.page.locator('.raid-line');
    return await line.isVisible() ? (await line.innerText()).replace(/\s+/g, ' ').trim() : '';
  }

  /** All text the player can see */
  async text() {
    return this.page.evaluate(() => document.body.innerText);
  }

  /** Names of the sound files started since the last call */
  async sounds() {
    return this.page.evaluate(() => window.__ear.started.splice(0));
  }

  /** Has the page asked the browser for sound at all? Before the first click the browser would refuse and complain */
  async hasSoundCard() {
    return this.page.evaluate(() => window.__ear.contexts.length > 0);
  }

  /** Wait for a sound that starts as soon as its file is loaded, which takes real time. Returns whether it did since the last sounds() */
  async hears(sound, patience = 20_000) {
    return this.page.waitForFunction(name => window.__ear.started.includes(name), sound, { timeout: patience })
      .then(() => true, () => false);
  }

  /** The volume of the last start of a sound, 0 to 1, or null if it never started. A loop may change it later */
  async volume(sound) {
    return this.page.evaluate(name => {
      const gain = window.__ear.gains[name];
      return gain ? Number(gain.gain.value.toFixed(3)) : null;
    }, sound);
  }

  /** Wait until all sound of the page is 'running' or 'suspended'. The browser needs a moment. Returns whether it is */
  async soundIs(state) {
    return this.page.waitForFunction(s => window.__ear.contexts.length > 0 && window.__ear.contexts.every(c => c.state === s),
      state, { timeout: 5000 }).then(() => true, () => false);
  }

  /** Files that the browser could not decode */
  async undecodable() {
    return this.page.evaluate(() => window.__ear.undecodable);
  }

  /** The colour of every pixel of a clip { x, y, width, height } of the page, as numbers 0xRRGGBB */
  async colours(clip) {
    await this.page.waitForTimeout(150); // CSS transitions run on the browser's own clock
    const png = (await this.page.screenshot({ clip })).toString('base64');
    return this.page.evaluate(async data => {
      const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const context = new OffscreenCanvas(image.width, image.height).getContext('2d');
      context.drawImage(image, 0, 0);
      const { data: p } = context.getImageData(0, 0, image.width, image.height);
      return Array.from({ length: p.length / 4 }, (_, i) => (p[i * 4] << 16) | (p[i * 4 + 1] << 8) | p[i * 4 + 2]);
    }, png);
  }

  /** Mean colour [red, green, blue] of a clip, by default of open space above the crosshairs */
  async colour(clip = { x: 300, y: 80, width: 400, height: 120 }) {
    const pixels = await this.colours(clip);
    return [16, 8, 0].map(shift => Number((pixels.reduce((sum, p) => sum + ((p >> shift) & 255), 0) / pixels.length).toFixed(1)));
  }

  /** How many listeners the page has on the window for keys, blur, resize and gamepads */
  async windowListeners() {
    return this.page.evaluate(() => window.__listeners());
  }

  async screenshot(name) {
    const file = `${this.name}-${name}.png`.replaceAll(' ', '-');
    await this.page.screenshot({ path: join(this.resultsDir, file) });
    this.screenshots.push(file);
  }

  // --- Reporting ---

  #record(check) {
    if (this.checks.some(c => c.label === check.label)) throw new Error(`Two checks named '${check.label}'`);
    this.checks.push(check);
  }

  /** Record a check and carry on. Returns whether it passed */
  expect(label, condition, detail) {
    this.#record({
      label,
      status: condition ? 'pass' : 'fail',
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
    });
    return Boolean(condition);
  }

  /** Say that checks were skipped, and why: a reason, or the label of the check that blocks them */
  cannotCheck(labels, because) {
    for (const label of [labels].flat()) this.#record({ label, status: 'not checked', because });
  }
}
