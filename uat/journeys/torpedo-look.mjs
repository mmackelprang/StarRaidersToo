/** Torpedoes of electricity and fire. The owner's wish: iOS has plain spheres */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { CELLS, change, filmOf, flickerOf, isCalm } from '../lib/flicker.mjs';
import { countDrawing } from '../lib/page-setup.mjs';

export const name = 'torpedo-look';
export const slow = 95;

const GALAXY = { ...QUIET_GALAXY, 65: [SCOUT] };
const HEIGHT = 540;
const RADIUS = 0.25;
/** Pixels for one unit at distance 1, with the camera of the game in a window of this height */
const SCALE = HEIGHT / 2 / Math.tan(0.4);
const channels = p => [p >> 16, (p >> 8) & 255, p & 255];
const isCyan = ([r, g, b]) => r < 100 && g > 150 && b > 200;
const isOrangeRed = ([r, g, b]) => r > 200 && g < 130 && b < 80;
const isWhiteHot = ([r, g, b]) => Math.min(r, g, b) > 200;
const isYellowHot = ([r, g, b]) => r > 240 && g > 200 && b < g;
const isLit = (r, g, b) => Math.max(r, g, b) > 90;

/** What surrounds a torpedo, as the player sees it: 4 radii in every direction */
async function lookAt(game, { position: [x, y, z] }) {
  const radius = RADIUS * SCALE / -z;
  const side = Math.round(8 * radius);
  const clip = { x: Math.round(480 + x * SCALE / -z - side / 2), y: Math.round(270 - y * SCALE / -z - side / 2), width: side, height: side };
  const pixels = (await game.colours(clip)).map(channels);
  const count = is => pixels.filter(is).length;
  /** Eighths of the circle in which something shines clearly outside the ball. The trail is only in one or two */
  const directions = new Set(pixels.flatMap((p, i) => {
    const [right, down] = [i % side - side / 2, Math.floor(i / side) - side / 2];
    const away = Math.hypot(right, down) / radius;
    return away > 1.5 && away < 3.5 && isLit(...p) ? [Math.floor(4 + 4 * Math.atan2(down, right) / Math.PI) % 8] : [];
  }));
  return { pixels, cyan: count(isCyan), orangeRed: count(isOrangeRed), white: count(isWhiteHot), yellow: count(isYellowHot), directions: directions.size };
}
const without = ({ pixels, ...rest }) => rest;
const isSame = (a, b) => a.pixels.every((p, i) => p.every((value, c) => value === b.pixels[i][c]));

/** Is the hot middle of the ball in the middle of the film? Otherwise the film would be of the empty space beside it */
const isAimed = ({ picture }) => picture[3 * (CELLS / 2 * CELLS + CELLS / 2)] + picture[3 * (CELLS / 2 * CELLS + CELLS / 2) + 1] > 300;
/** Frames between two shots of a volley. At this rate they would flash most, without the smaller flames */
const VOLLEY_APART = 6;
/** For more than a second in the film, and without flicker */
const isSafe = seen => seen.inView > 60 && isCalm(seen);

/**
 * Film one torpedo, and judge how it flickers and how much it changes in so many frames, at the same size in the film.
 * `place` is the part of the screen that it crosses, or where it stays. `owner`: follow the last one they fired
 */
async function watch(game, place, { frames, apart, owner }) {
  const views = owner ? [place, { owner }] : [place];
  const films = await filmOf(game.page, { views, scale: SCALE }, () => game.drawFrames(frames));
  const film = films.at(-1);
  const changes = film.slice(apart).map(({ picture }, i) => change(film[i].picture, picture)).sort((a, b) => a - b);
  // A strobe shows at the torpedo itself. How large the flashing area is counts on the screen, where the eye may rest
  return { inView: film.filter(isAimed).length, whole: flickerOf(film, HEIGHT).whole, area: flickerOf(films[0], HEIGHT).area, change: changes[Math.floor(changes.length / 2)] };
}

/** What one sees in the viewer from the nearest distance, 2. From farther away it is the same, but covers less */
async function watchInViewer(game) {
  const { bottom } = await game.page.locator('.object-viewer-overlay').evaluate(e => e.getBoundingClientRect().toJSON());
  await game.press('Equal');
  return watch(game, { x: 480, y: (bottom + HEIGHT) / 2, radius: RADIUS * SCALE / 2 }, { frames: 72, apart: 20 });
}

/** Six shots of enemies, so close together that all hit within a second. In the middle, where all of them arrive */
async function watchVolley(game) {
  const [film] = await filmOf(game.page, { views: [{ x: 480, y: 270, radius: 32 }], scale: SCALE }, async () => {
    for (let i = 0; i < 6; i++) {
      await game.holdEnemy(0, [i % 2 ? 9 : -9, i % 3 * 4 - 4, -40]);
      await game.orderEnemyToFire(0);
      await game.drawFrames(VOLLEY_APART);
    }
    await game.drawFrames(66);
  });
  return { frames: film.length, area: flickerOf(film, HEIGHT).area };
}

/** What Babylon.js says about a shader of the torpedoes that does not compile, and nothing else */
const isAboutTheShader = message => /^BJS - \[[\d:]+\]: (Error compiling effect|Unable to compile effect:|Uniforms: .*\bpictureHeight\b.*|Attributes: +position|Defines:\n[\s\S]*|Error: (VERTEX|FRAGMENT) SHADER ERROR: .*'this' : [\s\S]*)$/.test(message);

/** One that has flown far enough to be seen as a whole */
async function fire(game) {
  await game.press('Space');
  return (await game.step(4)).torpedoes.find(t => t.owner === 'player');
}
async function fireAtUs(game, distance) {
  await game.holdEnemy(0, [6, 2, -distance]);
  await game.orderEnemyToFire(0);
  return game.step(1);
}

export async function run(game) {
  const { page } = game;
  const reduceMotion = reduce => page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
  /** For the report: a flash is 2 turns, and areas are parts of what is safe */
  const flicker = seen => Object.fromEntries(Object.entries(seen).map(([what, { inView, whole, area }]) => [what, { inView, whole, area }]));
  await page.addInitScript(countDrawing);
  await game.start({ galaxy: GALAXY });
  await game.modelsLoaded();
  await game.press('0');

  const own = await fire(game);
  const electric = await lookAt(game, own);
  await game.screenshot('electric');
  game.expect('the first shot of the player is a white-hot ball with arcs all around, in cyan',
    electric.white > 10 && electric.cyan > 50 && electric.orangeRed === 0 && electric.directions >= 4, without(electric));
  await game.press('p');
  const pausedAt = (await game.state()).torpedoes[0];
  const still = await lookAt(game, pausedAt);
  await game.step(30);
  const later = await lookAt(game, pausedAt);
  game.expect('it stands still in a pause', isSame(still, later), [without(still), without(later)]);
  await game.press('p');
  await game.step(145);

  const inFlight = {};
  const watchOwn = async () => {
    await game.press('Space');
    return watch(game, { x: 480, y: 270, radius: 45 }, { frames: 70, apart: 5, owner: 'player' });
  };
  const watchTheirs = async () => {
    await fireAtUs(game, 45);
    const seen = await watch(game, { x: 480 + 6 / 45 * SCALE, y: 270 - 2 / 45 * SCALE, radius: 32 }, { frames: 72, apart: 5, owner: 'enemy' });
    await game.step(90); // Until the shields no longer flash
    return seen;
  };
  inFlight.electric = await watchOwn();

  await game.warpTo(65);
  await game.press('0');
  await fireAtUs(game, 40);
  let state = await game.step(40);
  state = await game.until(s => s.torpedoes[0]?.position[2] > -12, 60);
  const fiery = await lookAt(game, state.torpedoes[0]);
  await game.screenshot('fire');
  game.expect('that of an enemy is a yellow-hot ball with orange-red flames all around',
    fiery.yellow > 10 && fiery.orangeRed > 50 && fiery.cyan === 0 && fiery.directions >= 4, without(fiery));
  await game.press('f'); // Not earlier, because of the blue tint. Without shields the hit would end the game
  await game.until(s => s.torpedoes.length === 0, 60, 10);
  await game.step(90); // Until the shields no longer flash

  inFlight.fire = await watchTheirs();
  const volley = await watchVolley(game);
  await game.step(90);
  await game.press('f');
  game.expect('in flight no torpedo flickers more than is safe', Object.values(inFlight).every(isSafe), flicker(inFlight));
  game.expect('nor do six that hit within a second', volley.frames > 90 && Math.max(volley.area.general, volley.area.red) <= 0.8, volley);
  // Frozen ones differ too, because the torpedo comes nearer or goes: 0.21 and 0.08
  game.expect('the flames of an enemy move', inFlight.fire.change > 0.3, inFlight.fire.change);
  game.expect('and the arcs of the player', inFlight.electric.change > 0.3, inFlight.electric.change);

  const inViewer = {};
  for (const reduced of [true, false]) {
    await reduceMotion(reduced);
    await game.press('F10');
    for (const kind of ['fire', 'electric']) {
      await game.press('p'); // The fire is the last object, and electricity the one before
      inViewer[`${kind}${reduced ? ', calm' : ''}`] = await watchInViewer(game);
    }
    await game.press('Escape');
  }
  game.expect('nor does one in the viewer, also with reduced motion', Object.values(inViewer).every(isSafe), flicker(inViewer));
  game.expect('there they move too, but more slowly', ['fire', 'electric'].every(k => inViewer[k].change > 0.03),
    Object.fromEntries(Object.entries(inViewer).map(([k, seen]) => [k, seen.change])));

  // Nothing of them stays
  const things = () => page.evaluate(() => window.__drawing().things);
  const shoot = async () => {
    await game.holdEnemy(0, [60, 0, 60]);
    for (let i = 0; i < 5; i++) await game.press('Space');
    return game.step(145);
  };
  await shoot();
  const few = await things();
  for (let i = 0; i < 2; i++) state = await shoot();
  const many = await things();
  game.expect('10 shots later there is nothing more on the graphics card', state.torpedoes.length === 0 && JSON.stringify(many) === JSON.stringify(few), { few, many });

  // A game that ends with torpedoes in flight. Everything of it must go, so one such game is enough
  await game.press('Space');
  await game.press('Space');
  await game.setShip({ energyStore: 0 });
  state = await game.until(s => s.gameOver, 60, 10);
  await game.wait(11);
  const end = { inFlight: state.torpedoes.length, effects: state.effects, ...await things() };
  game.expect('nor after a game that ended with torpedoes in flight',
    end.inFlight === 0 && end.effects.length === 0 && !end.Texture && !end.Buffer && !end.VertexArray, end);

  // A graphics card that cannot do it
  await page.addInitScript(() => {
    const { shaderSource } = WebGL2RenderingContext.prototype;
    WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
      return shaderSource.call(this, shader, source.includes('vBack') ? `${source}\nthis does not compile` : source);
    };
  });
  await game.reload();
  await game.click('START GAME');
  await game.enterGame(GALAXY);
  const plain = await lookAt(game, await fire(game));
  await game.screenshot('plain');
  const complaints = game.pageErrors.filter(isAboutTheShader);
  game.pageErrors.splice(0, Infinity, ...game.pageErrors.filter(message => !isAboutTheShader(message))); // Any other one is a fault, and the runner says so
  game.expect('if its shader does not compile, the plain ball flies, and only the console tells why',
    complaints.length > 0 && plain.cyan > 100 && plain.directions <= 3, { ...without(plain), complaints: complaints.map(c => c.slice(0, 80)).slice(0, 8), count: complaints.length });
}
