/** The ships and the station of iOS: HumonScout.scn, HumonFighter.scn, HumonHunter.scn, zylonStation.scn */
import { SCOUT, FIGHTER, DESTROYER, QUIET_GALAXY } from '../driver.mjs';

export const name = 'models';
export const slow = 35;

const SHIPS = ['scout', 'fighter', 'destroyer'];
/** Width divided by height, seen from ahead. The Fighter lies between two wide wings, and the Destroyer stands */
const PROPORTIONS = { scout: r => r > 0.8 && r < 1.2, fighter: r => r > 1.4, destroyer: r => r < 0.7 };
const GALAXY = { ...QUIET_GALAXY, 65: [SCOUT, FIGHTER, DESTROYER], 66: 'starbase' };
const MIDDLE = { x: 480, y: 270 };
/** Where a ship at this distance ahead can be: around the crosshairs, without HUD and texts */
const AROUND = { x: 180, y: 70, width: 600, height: 400 };
const [NEAR, FAR] = [-14, -40];
const isHull = p => Math.max(p >> 16, (p >> 8) & 255, p & 255) > 45 && !isCrosshair(p);
/** Green or blue-green lines, which no ship has */
const isCrosshair = p => ((p >> 8) & 255) > 1.25 * (p >> 16) && ((p >> 8) & 255) >= (p & 255) * 0.9;

/** Middle and size of all that is lit around the crosshairs, in pixels */
async function silhouette(game) {
  const isLit = (await game.colours(AROUND)).map(isHull);
  // Stars are smaller than 5 pixels in at least one direction, and so not part of anything
  const isSolid = i => [-2, 2].every(d => isLit[i + d]) || [-2, 2].every(d => isLit[i + d * AROUND.width]);
  const places = isLit.flatMap((lit, i) => (lit && isSolid(i) ? [[i % AROUND.width, Math.floor(i / AROUND.width)]] : []));
  const [xs, ys] = [0, 1].map(axis => places.map(place => place[axis]).sort((a, b) => a - b));
  // Without the outermost hundredth, which may be a bright star after all
  const [from, to] = [xs, ys].reduce((ends, v) => [[...ends[0], v[Math.floor(v.length / 100)]], [...ends[1], v[Math.floor(v.length * 0.99)]]], [[], []]);
  return {
    pixels: places.length,
    size: [to[0] - from[0], to[1] - from[1]],
    offCentre: [AROUND.x + (from[0] + to[0]) / 2 - MIDDLE.x, AROUND.y + (from[1] + to[1]) / 2 - MIDDLE.y],
  };
}

export async function run(game) {
  await game.start({ galaxy: GALAXY });
  await game.modelsLoaded();
  let state = await game.warpTo(65);
  game.expect('every ship has the shape of iOS', state.enemies.length === 3 && state.enemies.every(e => e.detailed), state.enemies);
  /** One ship ahead, and the others out of sight */
  const show = async (index, z) => {
    const count = (await game.state()).enemies.length;
    for (let i = 0; i < count; i++) await game.holdEnemy(i, i === index ? [0, 0, z] : [80 + 20 * i, 0, 60]);
    return game.step(2);
  };
  for (const [i, ship] of SHIPS.entries()) {
    await show(i, FAR);
    const far = await silhouette(game);
    await game.screenshot(ship);
    game.expect(`the ${ship} is in the middle of the crosshairs`, far.pixels > 200 && far.offCentre.every(d => Math.abs(d) < 8), far);
    const [width, height] = far.size;
    game.expect(`the ${ship} has its own outline`, PROPORTIONS[ship](width / height), far.size);
    await show(i, NEAR);
    await game.screenshot(`${ship}-near`);
    const near = await silhouette(game);
    game.expect(`the ${ship} fills the crosshairs when it is near`, near.pixels > 4 * far.pixels, { far, near });
  }
  // The box that torpedoes hit has not changed. From the first ship to the last, as the list gets shorter
  for (const ship of SHIPS) {
    await show(0, FAR);
    const { enemies } = await game.press('Space');
    const hit = await game.until(s => s.enemies.length < enemies.length, 60);
    game.expect(`a torpedo hits the ${ship} in the crosshairs`, hit, enemies);
    await game.step(60);
  }

  state = await game.warpTo(66);
  await game.screenshot('station');
  game.expect('the station has the shape of iOS', state.stationDetailed, state.stationDetailed);

  // Without the files, on the next visit
  let refused = 0;
  await game.page.route('**/models/*.glb', route => { refused += 1; return route.abort('blockedbyclient'); });
  await game.reload();
  await game.click('START GAME');
  await game.enterGame(GALAXY);
  state = await game.warpTo(65);
  game.expect('without the files the game starts and has simple ships',
    refused === 4 && state.modelsLoaded.length === 0 && state.enemies.length === 3 && state.enemies.every(e => !e.detailed), { refused, enemies: state.enemies });
  for (const [i, x] of [-12, 0, 12].entries()) await game.holdEnemy(i, [x, 0, -30]);
  await game.step(2);
  await game.step(30); // The first pictures may lack what is new, until the browser has its shaders
  await game.screenshot('simple-ships');
  await game.warpTo(66);
  state = await game.step(30);
  await game.screenshot('simple-station');
  game.expect('and a simple station', state.station && !state.stationDetailed, [state.station, state.stationDetailed]);
}
