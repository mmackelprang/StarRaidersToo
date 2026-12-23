/** The streaks that rush past in a warp are no danger to players who get seizures from flicker. iOS has no streaks */
import { QUIET_GALAXY } from '../driver.mjs';
import { filmOfScreen, screenFlickerOf } from '../lib/flicker.mjs';

export const name = 'warp-flicker';

const SCREEN = { width: 960, height: 540 };
/** Every layer of streaks has passed at least once by then */
const FRAMES = 110;
/** Half of what is safe, as in 'explosion-flicker' */
const LIMIT = 0.5;

/** Cells brighter than anything of the tunnel */
const brightIn = picture => picture.filter((value, i) => i % 3 === 2 && value > 140).length;

export async function run(game) {
  await game.start({ galaxy: QUIET_GALAXY });
  await game.engageWarp(66);
  await game.step(30);
  await game.screenshot('streaks');
  const film = await filmOfScreen(game.page, SCREEN, () => game.drawFrames(FRAMES));
  const { warping } = await game.state();
  const streaks = Math.max(...film.map(brightIn));
  game.expect('the warp shows streaks of light', warping && streaks > 20, { warping, streaks });
  const flicker = screenFlickerOf(film, SCREEN);
  game.expect('they do not flicker more than is safe',
    film.length > 0.9 * FRAMES && Math.max(flicker.together.general, flicker.together.red) <= LIMIT, { frames: film.length, streaks, ...flicker });
}
