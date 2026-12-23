/** Flying through the explosion of a ship is no danger to players who get seizures from flicker. iOS has no such rule */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { filmOfScreen, screenFlickerOf } from '../lib/flicker.mjs';

export const name = 'explosion-flicker';
export const slow = 50;

const SCREEN = { width: 960, height: 540 };
const OUT_OF_THE_WAY = [60, 0, 60];
/** An explosion ends by itself after so many steps */
const LONGEST = 300;
/**
 * `skip`: steps after the kill in which nothing is near. Then `frames` are filmed: the second before the sparks pass, and
 * while they do. At these places and speeds the sparks flashed most: straight ahead before they were made to grow dim near
 * the camera, and to the side with that
 */
const FLIGHTS = [
  { what: 'at the speed of every new game', key: '2', at: [0, 0, -20], skip: 25, frames: 95 },
  { what: 'at a high speed', key: '5', at: [0, 0, -40], skip: 15, frames: 90 },
  { what: 'past one to the side', key: '2', at: [3.4, 0, -16], skip: 0, frames: 95 },
];

/** Half of what is safe: in a larger window the screen fills more of the view */
const LIMIT = 0.5;

/** Shoot the first enemy at this place */
async function kill(game, at) {
  const before = (await game.state()).enemies.length;
  await game.holdEnemy(0, at);
  await game.press('Space');
  for (let i = 0; i < 80; i++) {
    await game.holdEnemy(0, at);
    if ((await game.step(1)).enemies.length < before) return true;
  }
  return false;
}

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: FLIGHTS.map(() => SCOUT) } });
  await game.modelsLoaded();
  await game.warpTo(65);
  for (const { what, key, at, skip, frames } of FLIGHTS) {
    await game.press(key);
    for (let i = 1; i < (await game.state()).enemies.length; i++) await game.holdEnemy(i, OUT_OF_THE_WAY);
    const killed = await kill(game, at);
    await game.step(skip);
    const film = await filmOfScreen(game.page, SCREEN, () => game.drawFrames(frames));
    const { effects } = await game.state();
    const flicker = screenFlickerOf(film, SCREEN);
    // The film must show the explosion, or it proves nothing
    const lit = Math.max(...film.map(picture => picture.filter((value, i) => i % 3 === 0 && value > 60 && picture[i + 2] < value / 2).length));
    game.expect(`flying through an explosion does not flicker more than is safe, ${what}`,
      killed && film.length > 0.9 * frames && lit > 20 && effects.includes('explosion') && Math.max(flicker.together.general, flicker.together.red) <= LIMIT,
      { killed, frames: film.length, lit, effects, ...flicker });
    await game.step(LONGEST);
  }
}
