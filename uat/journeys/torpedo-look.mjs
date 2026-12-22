/** Torpedoes of electricity and fire. The owner's wish: iOS has plain spheres */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { countDrawing } from '../lib/page-setup.mjs';

export const name = 'torpedo-look';
export const slow = 1;

const GALAXY = { ...QUIET_GALAXY, 65: [SCOUT], 66: [SCOUT] };
const RADIUS = 0.25;
/** Pixels for one unit at distance 1, with the camera of the game in a window 540 high */
const SCALE = 270 / Math.tan(0.4);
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
/** The part of the pixels that differ clearly */
const change = (a, b) => a.pixels.filter((p, i) => p.some((value, c) => Math.abs(value - b.pixels[i][c]) > 30)).length / a.pixels.length;

/** Mean brightness of the picture in percent of white, without waiting for anything */
const brightness = page => page.evaluate(() => {
  const small = new OffscreenCanvas(192, 108).getContext('2d');
  small.drawImage(document.getElementById('gameCanvas'), 0, 0, 192, 108);
  const { data } = small.getImageData(0, 0, 192, 108);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return sum / 2.55 / (data.length / 4);
});
/** How often the values turn round after going up or down by more than this */
function swings(values, by) {
  let [count, low, high, direction] = [0, values[0], values[0], 0];
  for (const value of values) {
    [low, high] = [Math.min(low, value), Math.max(high, value)];
    if (direction >= 0 && high - value > by) [count, direction, low] = [count + 1, -1, value];
    else if (direction <= 0 && value - low > by) [count, direction, high] = [count + 1, 1, value];
  }
  return count;
}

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
  game.expect('it stands still in a pause', change(still, later) === 0, change(still, later));
  await game.press('p');
  await game.step(145);

  await game.warpTo(65);
  await game.press('0');
  await fireAtUs(game, 40);
  let state = await game.until(s => s.torpedoes[0]?.position[2] > -12, 100);
  const fiery = await lookAt(game, state.torpedoes[0]);
  await game.screenshot('fire');
  game.expect('that of an enemy is a yellow-hot ball with orange-red flames all around',
    fiery.yellow > 10 && fiery.orangeRed > 50 && fiery.cyan === 0 && fiery.directions >= 4, without(fiery));
  const [before] = state.torpedoes;
  state = await game.step(3);
  const moved = await lookAt(game, state.torpedoes[0]);
  // The same torpedo at another size: compare what does not depend on that
  game.expect('its flames move', moved.pixels.length > fiery.pixels.length && moved.orangeRed > 50, [before, state.torpedoes[0]]);
  await game.press('f'); // Not earlier, because of the blue tint. Without shields the hit would end the game
  await game.until(s => s.torpedoes.length === 0, 60);
  await game.step(90); // Until the shields no longer flash

  await fireAtUs(game, 45);
  const light = [];
  for (state = await game.state(); state.torpedoes.length > 0 && light.length < 120; state = await game.step(1)) light.push(await brightness(page));
  const last = light.slice(-60);
  game.expect('in its last 60 steps before the hit the picture never flickers',
    last.length === 60 && swings(last, 10) === 0 && swings(last, 1) <= 1, { swingsBy10: swings(last, 10), swingsBy1: swings(last, 1), brightest: Math.max(...last).toFixed(2) });

  // Nothing of them stays
  const things = () => page.evaluate(() => window.__drawing().things);
  await game.press('f');
  await game.setGalaxy(GALAXY);
  await game.warpTo(66);
  await game.press('0');
  const shoot = async () => {
    await game.holdEnemy(0, [60, 0, 60]);
    for (let i = 0; i < 5; i++) await game.press('Space');
    return game.step(145);
  };
  await shoot();
  const few = await things();
  for (let i = 0; i < 10; i++) state = await shoot();
  const many = await things();
  game.expect('50 shots later there is nothing more on the graphics card', state.torpedoes.length === 0 && JSON.stringify(many) === JSON.stringify(few), { few, many });

  // Three games that end with torpedoes in flight
  const ends = [];
  for (let i = 0; i < 3; i++) {
    await game.press('Space');
    await game.press('Space');
    await game.setShip({ energyStore: 0 });
    state = await game.until(s => s.gameOver, 60);
    await game.wait(11);
    ends.push({ inFlight: state.torpedoes.length, effects: state.effects, ...await things() });
    await game.click('RETURN TO BASE');
    await game.wait(4.1);
    await game.click('START GAME');
    await game.enterGame(GALAXY);
  }
  game.expect('nor after three games that ended with torpedoes in flight',
    ends.every(e => e.inFlight === 0 && e.effects.length === 0 && !e.Texture && !e.Buffer && !e.VertexArray), ends);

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
  const isAbout = message => /BJS|torpedo|shader|compile|vBack|Vertex code|Fragment code|Uniforms|Attributes|Defines|Error|line/i.test(message);
  const complaints = game.pageErrors.splice(0);
  game.expect('if its shader does not compile, the plain ball flies, and only the console tells why',
    complaints.length > 0 && complaints.every(isAbout) && plain.cyan > 100 && plain.directions <= 3, { ...without(plain), complaints: complaints.map(c => c.slice(0, 80)).slice(0, 8), count: complaints.length });
}
