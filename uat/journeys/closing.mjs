/** Games that are closed while they still read the models of the ships, which come in the background */
import { QUIET_GALAXY, SCOUT } from '../driver.mjs';
import { countDrawing } from '../lib/page-setup.mjs';

export const name = 'closing';
export const slow = 65;

/** Milliseconds after which a scene is closed: from the first byte until all models are there, which takes about 700 */
const MOMENTS = Array.from({ length: 24 }, (_, i) => 15 * i);
/**
 * Whether games left no textures, buffers and the like. Programs and their shaders may stay: Babylon.js compiles some that
 * arrive after the end of a game, and shares them by name with the next game, so that nobody may delete them for the first
 */
const isTidy = ({ contexts, things }) => contexts === 1 && Object.keys(things).every(kind => ['Program', 'Shader'].includes(kind));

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

/**
 * A shader of a closed scene that is ready only while the next one draws. Both draw through one WebGL context, and the next
 * one does not ask which program is in use: it would set its values in the wrong one
 */
const compileLate = page => page.evaluate(async () => {
  const { createScene } = await import('/src/scene/SceneSetup.ts');
  const canvas = document.getElementById('gameCanvas');
  const compile = (engine, colour, wait) => engine.createEffect({
    vertexSource: 'attribute vec3 position; uniform mat4 world; void main() { gl_Position = world * vec4(position, 1.0); }',
    fragmentSource: `uniform float light; void main() { gl_FragColor = vec4(${colour}, light, 0.0, 1.0); }`,
  }, { attributes: ['position'], uniformsNames: ['world', 'light'], uniformBuffersNames: [], samplers: [], defines: '',
    fallbacks: null, onCompiled: null, onError: null, extraInitializationsAsync: wait,
    disableParallelShaderCompilation: true }); // Or Babylon.js would never finish it for an engine that has ended
  const until = async isDone => {
    for (let i = 0; i < 100 && !isDone(); i++) await new Promise(done => { setTimeout(done, 20); });
    return isDone();
  };
  let arrive;
  const held = new Promise(done => { arrive = done; });
  const first = createScene(canvas);
  let isCompiled = false; // Not isReady(), which is always true once the engine has ended
  compile(first.engine, '0.1', () => held).onCompileObservable.addOnce(() => { isCompiled = true; });
  first.dispose();
  const second = createScene(canvas);
  const own = compile(second.engine, '0.2');
  const isDrawing = await until(() => own.isReady());
  second.engine.enableEffect(own);
  const gl = canvas.getContext('webgl2');
  const before = gl.getParameter(gl.CURRENT_PROGRAM);
  const wasLate = !isCompiled;
  arrive();
  const hasArrived = await until(() => isCompiled);
  const isKept = before !== null && gl.getParameter(gl.CURRENT_PROGRAM) === before;
  second.dispose();
  return { isDrawing, wasLate, hasArrived, isKept };
});

/** Between the texts: nothing but stars and the crosshairs, unless a ship is there */
const SKY = { x: 180, y: 70, width: 600, height: 400 };
const isLit = p => Math.max(p >> 16, (p >> 8) & 255, p & 255) > 60;
/** Lit pixels in the sky, without the green of the crosshairs */
const litIn = async game => (await game.colours(SKY)).filter(p => isLit(p) && ((p >> 8) & 255) <= 1.25 * (p >> 16)).length;

/** From the game that runs now, by its end, into the next one */
async function playAgain(game, galaxy) {
  await game.click('RETURN TO BASE');
  await game.wait(4.1);
  await game.click('START GAME');
  return game.enterGame(galaxy);
}

export async function run(game) {
  const { page } = game;
  await page.addInitScript(countDrawing);
  await page.goto(game.url);
  const scenes = await openAndClose(page, MOMENTS);
  game.expect('closing a scene that reads models causes no error', game.pageErrors.length === 0, [...new Set(game.pageErrors)].slice(0, 5));
  game.expect('and takes no time', scenes.slowest < 200, scenes.slowest);
  game.expect('the next scene gets all models', scenes.loaded === 4 && scenes.missing.length === 0, scenes);
  game.expect('every load ends with its scene', scenes.ended, scenes.ended);
  game.expect('no textures and buffers stay on the graphics card', isTidy(scenes.drawing), scenes.drawing);
  const shader = await compileLate(page);
  game.expect('a shader of a closed scene that comes late leaves the next one its program', Object.values(shader).every(Boolean), shader);

  // Babylon.js shares compiled shaders between games. One that the first game asked for comes when the second one runs
  let arrive;
  const late = new Promise(done => { arrive = done; });
  const heldFiles = new Set();
  await page.route(/\/(default|color|pbr)\.fragment[^/]*\.js/, async route => {
    heldFiles.add(route.request().url().match(/(\w+)\.fragment/)[1]);
    await late;
    return route.continue().catch(() => {});
  });
  await game.start();
  await game.setShip({ energyStore: 0 });
  await game.until(s => s.gameOver, 60);
  await game.wait(11);
  await playAgain(game, { ...QUIET_GALAXY, 65: [SCOUT] });
  const dark = await litIn(game);
  const programs = await page.evaluate(() => window.__drawing().things.Program ?? 0);
  arrive();
  // Both games compile it, before the clock of the page goes on: a timer of the first game must not take it from the second
  await page.waitForFunction(count => window.__drawing().things.Program >= count, programs + 2, { timeout: 20_000 });
  await page.waitForTimeout(500);
  await game.modelsLoaded();
  await game.step(30);
  await game.screenshot('second-game');
  const stars = await litIn(game);
  game.expect('a shader that comes after its game has ended: the next game shows its stars', heldFiles.has('default') && dark === 0 && stars > 100,
    { heldFiles: [...heldFiles], dark, stars });
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -40]);
  await game.step(30);
  await game.screenshot('second-game-ship');
  const ship = await litIn(game);
  game.expect('and its ships', ship > stars + 2000, { stars, ship });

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
  await game.reload(); // So that the models are asked for once more
  await game.click('START GAME');
  await game.enterGame();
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
    await playAgain(game, QUIET_GALAXY);
  }
  game.expect('a game that ends while its models come goes at once, with its textures and buffers, three times',
    closed.every(c => c.isReading && c.screen === 'gameOver' && c.engines === 0 && isTidy(c.drawing)), closed);
  send.now();
  await game.modelsLoaded();
  const engines = await page.evaluate(() => window.__uat.engines());
  game.expect('the fourth game has its models, and is the only one', engines === 1, engines);
}
