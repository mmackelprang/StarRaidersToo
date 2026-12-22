/** Games that are closed while they still read the models of the ships, which come in the background */
import { QUIET_GALAXY } from '../driver.mjs';
import { countDrawing } from '../lib/page-setup.mjs';

export const name = 'closing';

/** Milliseconds after which a scene is closed: from the first byte until all models are there, which takes about 700 */
const MOMENTS = Array.from({ length: 24 }, (_, i) => 15 * i);
const isEmpty = drawing => Object.keys(drawing.things).length === 0;

/**
 * Scenes with models, without the rest of the game, on the clock of the browser, so that closing hits every step of reading.
 * Each opens on the canvas as soon as the one before is closed. The last one may read to the end
 */
const openAndClose = (page, moments) => page.evaluate(async delays => {
  const [{ createScene }, { ModelLibrary }] = await Promise.all(['/src/scene/SceneSetup.ts', '/src/models/ModelLibrary.ts'].map(m => import(m)));
  await import('/src/models/readGlb.ts'); // It would take most of the time at the first visit
  const canvas = document.getElementById('gameCanvas');
  canvas.style.display = 'block';
  const pause = ms => new Promise(done => { setTimeout(done, ms); });
  const closings = [];
  const loads = [];
  for (const delay of delays) {
    const { scene, dispose } = createScene(canvas);
    loads.push(ModelLibrary.load(scene));
    await pause(delay);
    const start = performance.now();
    dispose();
    closings.push(performance.now() - start);
  }
  const { scene, dispose } = createScene(canvas);
  const missing = await ModelLibrary.load(scene);
  const ended = await Promise.race([Promise.all(loads).then(() => true), pause(5000).then(() => false)]);
  const loaded = ModelLibrary.loaded(scene).length;
  dispose();
  await pause(1000); // For all that comes late
  return { slowest: Math.round(Math.max(...closings)), missing, loaded, ended, drawing: window.__drawing() };
}, moments);

export async function run(game) {
  const { page } = game;
  await page.addInitScript(countDrawing);
  await page.goto(game.url);
  const scenes = await openAndClose(page, MOMENTS);
  game.expect('closing a scene that reads models causes no error', game.pageErrors.length === 0, [...new Set(game.pageErrors)].slice(0, 5));
  game.expect('and takes no time', scenes.slowest < 200, scenes.slowest);
  game.expect('the next scene gets all models', scenes.loaded === 4 && scenes.missing.length === 0, scenes);
  game.expect('every load ends with its scene', scenes.ended, scenes.ended);
  game.expect('nothing stays on the graphics card', isEmpty(scenes.drawing) && scenes.drawing.contexts === 1, scenes.drawing);

  // Whole games, whose files come just before they close. On the stepped clock they are hardly ever caught with half a
  // model, as the scenes above are. This is about what else a game must take along
  let send;
  await page.route('**/models/*.glb', async route => { await send?.held; return route.continue().catch(() => {}); });
  const hold = () => {
    send = {};
    send.held = new Promise(done => { send.now = done; });
  };
  const drawing = () => page.evaluate(() => window.__drawing());
  hold();
  await game.start();
  const closed = [];
  for (const pictures of [1, 5, 10]) {
    await game.setShip({ energyStore: 0 });
    await game.until(s => s.gameOver, 60);
    await game.wait(2.9); // The result comes after 2 seconds, and the screen fades for one
    const before = (await drawing()).things.Texture;
    send.now();
    // Of the 16 that belong to the models. So they are on their way, on any computer
    await page.waitForFunction(count => window.__drawing().things.Texture >= count, before + pictures, { timeout: 20_000 });
    const isReading = (await game.state()).modelsLoaded.length < 4;
    const { screen } = await game.step(12);
    await page.waitForTimeout(300); // For what comes late
    closed.push({ isReading, screen, engines: await page.evaluate(() => window.__uat.engines()), drawing: await drawing() });
    await game.wait(8); // Until the button can be reached
    hold();
    await game.click('RETURN TO BASE');
    await game.wait(4.1);
    await game.click('START GAME');
    await game.enterGame(QUIET_GALAXY);
  }
  game.expect('a game that ends while its models come goes at once, with all it has drawn, three times',
    closed.every(c => c.isReading && c.screen === 'gameOver' && c.engines === 0 && c.drawing.contexts === 1 && isEmpty(c.drawing)), closed);
  send.now();
  await game.modelsLoaded();
  const engines = await page.evaluate(() => window.__uat.engines());
  game.expect('the fourth game has its models, and is the only one', engines === 1, engines);
}
