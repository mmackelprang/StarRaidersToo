/** Whoever cannot die may be under fire without end. That must not flicker more than is safe, however long it lasts */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { filmOfScreen, screenFlickerOf } from '../lib/flicker.mjs';

export const name = 'god-mode-flicker';
export const slow = 50;

const SCREEN = { width: 960, height: 540 };
/**
 * The worst that chance can bring: all seven fire so close together that their torpedoes would flash most, and again as soon
 * as they can. When they fired as they liked for 60 s, with 45 hits, 0.16 was the most
 */
const [VOLLEY_APART, AGAIN] = [6, 186];
/** Of the film, before the second volley, and after it until all have hit */
const [BEFORE, AFTER] = [6, 72];

/** Half of what is safe, as in 'explosion-flicker'. All places that flash too often, at whatever time, may be as much as is safe */
const LIMIT = 0.5;

/** Note when a flash of the shields begins */
const watchFlashes = page => page.evaluate(() => {
  window.__flashes = [];
  let wasLit = false;
  const tint = document.querySelector('.shield-tint');
  new MutationObserver(() => {
    const isLit = Number(/([\d.]+)\)$/.exec(tint.style.backgroundColor)?.[1]) > 0.2;
    if (isLit && !wasLit) window.__flashes.push(performance.now());
    wasLit = isLit;
  }).observe(tint, { attributes: true });
});

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: Array(7).fill(SCOUT) } });
  await game.modelsLoaded();
  for (const letter of 'zylon') await game.press(letter);
  await game.press('f');
  await watchFlashes(game.page);
  await game.warpTo(65);
  await game.press('0');
  await game.sounds();
  const volley = async (play) => {
    for (let i = 0; i < 7; i++) {
      await game.holdEnemy(i, [i % 2 ? 9 : -9, i % 3 * 4 - 4, -40]);
      await game.orderEnemyToFire(i);
      await play(VOLLEY_APART);
    }
  };
  // The second time is worse than the first
  await volley(steps => game.step(steps));
  await game.step(AGAIN - 7 * VOLLEY_APART - BEFORE);
  const film = await filmOfScreen(game.page, SCREEN, async () => {
    await game.drawFrames(BEFORE);
    await volley(frames => game.drawFrames(frames));
    await game.drawFrames(AFTER);
  });
  const hits = (await game.sounds()).filter(sound => sound === 'forcefieldHit').length;
  const flashes = await game.page.evaluate(() => window.__flashes);
  const most = Math.max(0, ...flashes.map((t, i) => flashes.slice(i).filter(u => u - t <= 1000).length));
  const { together, places } = screenFlickerOf(film, SCREEN);
  game.expect('under fire from seven enemies nothing flickers more than is safe',
    hits >= 14 && Math.max(together.general, together.red) <= LIMIT && Math.max(places.general, places.red) <= 1, { hits, together, places });
  game.expect('and the shields flash no more than three times in a second', flashes.length > 3 && most <= 3, { flashes: flashes.length, most });
}
