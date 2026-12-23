/** A browser without WebGL, or a game that cannot start for another reason: the player is told, and gets back to the menu */
import { QUIET_GALAXY } from '../driver.mjs';
import { look } from '../lib/layout.mjs';

export const name = 'no-webgl';
export const context = { hasTouch: true };

const DESKTOP = { width: 960, height: 540 };
const PHONE = { width: 390, height: 844 };
const PARTS = { text: '.failure-text', hint: '.continue-hint' };

export async function run(game) {
  const { page } = game;
  await page.addInitScript(() => {
    window.__refuse = /webgl/;
    window.__break = false;
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      if (window.__break && type === '2d') throw new Error('broken on purpose');
      return window.__refuse?.test(type) ? null : getContext.call(this, type, ...rest);
    };
  });
  await game.open({ settings: { prologueEnabled: false, invertedAxis: false, difficulty: 'Cadet' } });
  const start = async () => {
    await game.click('START GAME');
    return game.wait(2.1); // Fade out and in
  };
  const isBack = async () => {
    const { screen } = await game.wait(2.1);
    return screen === 'mainMenu' && await game.shows('START GAME') && !await game.shows('WebGL');
  };

  await start();
  await game.sounds();
  if (!game.expect('without WebGL START GAME says so', await game.shows('This game needs WebGL'), await game.text() || 'an empty screen')) return;
  await look(game, 'no WebGL', { parts: PARTS, expected: ['text', 'hint'], smallestFont: 14, sizes: [PHONE, DESKTOP] });
  await game.wait(2);
  const sounds = await game.sounds();
  game.expect('and no sound of the game starts', sounds.length === 0, sounds);
  await page.keyboard.press('Enter');
  game.expect('Enter leads back to the menu', await isBack(), await game.text());
  await start();
  await page.mouse.click(480, 100);
  game.expect('so does a click', await isBack(), await game.text());
  await start();
  await game.tap(page.locator('body'));
  game.expect('and a tap', await isBack(), await game.text());

  // The game gets a picture, but breaks while it is set up
  await page.evaluate(() => { window.__refuse = null; window.__break = true; });
  await start();
  await page.waitForFunction(() => document.body.innerText.includes('could not start'), null, { timeout: 20_000 }).catch(() => {});
  const told = game.pageErrors.splice(0);
  game.expect('a game that breaks while it starts says so too, also in the console',
    await game.shows('The game could not start') && told.length === 1, { text: await game.text(), told });
  await page.keyboard.press('Enter');
  game.expect('and leads back to the menu', await isBack(), await game.text());

  await page.evaluate(() => { window.__break = false; });
  await game.click('START GAME');
  const state = await game.enterGame(QUIET_GALAXY);
  game.expect('once the browser allows it, the next game plays', state.playing && state.energy > 0, state.screen);
}
