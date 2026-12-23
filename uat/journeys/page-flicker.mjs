/**
 * Torpedoes, an explosion, the flashes of the shields and those of the end, all within three seconds: together they must not
 * flicker more than is safe. The other films show only the canvas, and these flashes are elements that lie over it
 */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { filmOfPage, screenFlickerOf } from '../lib/flicker.mjs';

export const name = 'page-flicker';
export const slow = 40;

const SCREEN = { width: 960, height: 540 };
const FRAMES = 175;
/** Seven enemies fire, one after the other. The nearest one is shot, and later the energy is gone */
const VOLLEY_APART = 6;
const SHOTS = [40, 60];
const END = 75;

/** Half of what is safe, as in 'explosion-flicker' */
const LIMIT = 0.5;

export async function run(game) {
  const { page } = game;
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: Array(7).fill(SCOUT) } });
  await game.modelsLoaded();
  await game.press('f');
  await game.warpTo(65);
  await game.press('0');
  for (let i = 0; i < 7; i++) await game.holdEnemy(i, i === 0 ? [0, 0, -14] : [i % 2 ? 9 : -9, i % 3 * 4 - 4, -40]);
  await game.sounds();
  const film = await filmOfPage(page, SCREEN, FRAMES, async (frame) => {
    if (frame < END) await game.setShip({ shieldStrength: 100 });
    if (frame === END) await game.setShip({ energyStore: 0 });
    if (frame % VOLLEY_APART === 0 && frame < 7 * VOLLEY_APART) await game.orderEnemyToFire(frame / VOLLEY_APART);
    if (SHOTS.includes(frame)) await page.keyboard.down('Space');
    if (SHOTS.includes(frame - 2)) await page.keyboard.up('Space');
    await game.drawFrames(1);
  });
  const { gameOver } = await game.state();
  const sounds = await game.sounds();
  const count = pattern => sounds.filter(sound => pattern.test(sound)).length;
  const seen = { gameOver, hits: count(/^forcefieldHit$/), explosions: count(/^explosion/) };
  // The film must show what lies over the canvas, or it proves nothing: an empty place that turns blue, and later white
  const cell = 3 * (20 * SCREEN.width / 4 + 60);
  const colours = film.map(picture => [...picture.subarray(cell, cell + 3)]);
  seen.shieldFlash = Math.max(...colours.map(([red, , blue]) => blue - red));
  seen.finalFlash = Math.max(...colours.slice(END).map(([red]) => red));
  const { together, places } = screenFlickerOf(film, SCREEN);
  game.expect('the film shows a fight with an explosion, flashes of the shields and the end',
    gameOver && seen.hits >= 2 && seen.explosions >= 1 && seen.shieldFlash > 100 && seen.finalFlash > 50, seen);
  game.expect('all of it together does not flicker more than is safe',
    Math.max(together.general, together.red, places.general, places.red) <= LIMIT, { together, places });
}
