/** Whoever cannot die may be under fire without end. That must not flicker more than is safe, however long it lasts */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { filmOfScreen, screenFlickerOf } from '../lib/flicker.mjs';

export const name = 'god-mode-flicker';
export const slow = 1;

const SCREEN = { width: 960, height: 540 };
const [PART, BEFORE] = [240, 60];
/**
 * The worst that chance can bring: all seven fire so close together that their torpedoes would flash most, and again as soon
 * as they can. When they fired as they liked for 60 s, with 45 hits, 0.16 was the most
 */
const [VOLLEY_APART, SOONEST] = [6, 185];

/** Half of what is safe, as in 'explosion-flicker' */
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

async function fight(game, parts, play) {
  const worst = { general: 0, red: 0 };
  const all = [];
  let film = [];
  let hits = 0;
  await game.sounds();
  for (let part = 0; part < parts; part++) {
    film = film.slice(-BEFORE).concat(await filmOfScreen(game.page, SCREEN, () => play(part * PART)));
    const { together, places } = screenFlickerOf(film, SCREEN);
    all.push([together.general, together.red, places.general, places.red]);
    worst.general = Math.max(worst.general, together.general);
    worst.red = Math.max(worst.red, together.red);
    hits += (await game.sounds()).filter(sound => sound === 'forcefieldHit').length;
  }
  return { worst, hits, all };
}

export async function run(game) {
  const galaxy = { ...QUIET_GALAXY, 65: Array(7).fill(SCOUT), 66: Array(7).fill(SCOUT) };
  await game.start({ galaxy });
  await game.modelsLoaded();
  for (const letter of 'zylon') await game.press(letter);
  await game.press('f');
  await watchFlashes(game.page);
  await game.warpTo(65);
  await game.press('0');
  const under = await fight(game, 2, async from => {
    for (let frame = from; frame < from + PART; frame += VOLLEY_APART) {
      const enemy = frame % (Math.ceil(SOONEST / VOLLEY_APART) * VOLLEY_APART) / VOLLEY_APART;
      if (enemy < 7) {
        await game.holdEnemy(enemy, [enemy % 2 ? 9 : -9, enemy % 3 * 4 - 4, -40]);
        await game.orderEnemyToFire(enemy);
      }
      await game.drawFrames(VOLLEY_APART);
    }
  });
  const flashes = await game.page.evaluate(() => window.__flashes);
  const most = Math.max(0, ...flashes.map((t, i) => flashes.slice(i).filter(u => u - t <= 1000).length));
  game.expect('under fire from seven enemies nothing flickers more than is safe', Math.max(under.worst.general, under.worst.red) <= LIMIT && under.hits >= 14, under);
  game.expect('and the shields flash no more than three times in a second', flashes.length > 3 && most <= 3, { flashes: flashes.length, most });
  await game.warpTo(66);
  const back = await fight(game, 1, async () => {
    for (let frames = 0; frames < PART; frames += 20) {
      await game.page.keyboard.press('Space');
      await game.drawFrames(20);
    }
  });
  game.expect('nor when the player shoots back', Math.max(back.worst.general, back.worst.red) <= LIMIT && (await game.state()).enemies.length < 4, back);
}
