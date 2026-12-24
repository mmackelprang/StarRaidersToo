/** On a phone everything in flight and on the map must be within reach. The other screens: 'touch-screens' */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { BEHIND_MAP, FLIGHT, FONTS, look, MAP, PARTS, READOUT, SIZES } from '../lib/layout.mjs';

export const name = 'touch-layout';
export const slow = 75;
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

/** Small phones, upright and on their side. Only in flight, where the most things are on the screen at once */
const SMALL = [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 568, height: 320 }, { width: 640, height: 360 }];

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase', 66: [SCOUT, SCOUT, SCOUT] } });
  const check = (what, expected, ignored, sizes) => look(game, what, { sizes, parts: PARTS, expected, ignored, smallestFont: READOUT, fonts: FONTS });

  await game.press('t');
  await game.warpTo(65);
  await game.wait(4.5);
  await check('repair', [...FLIGHT, 'PAUSE', 'message', 'enemies'], [], [...SIZES, ...SMALL]);

  await game.warpTo(66);
  for (let i = 0; i < 3; i++) await game.holdEnemy(i, [(i - 1) * 30, 0, -200]);
  await game.press('0');
  await game.press('f');
  await game.setShip({ shieldStrength: 1 });
  await game.holdEnemy(0, [0, 0, -30]);
  await game.orderEnemyToFire(0);
  await game.step(1);
  if (!await game.until(s => !s.shieldsUp, 100)) throw new Error('The shields did not fail');
  await check('alarm', [...FLIGHT, 'PAUSE', 'alert', 'enemies'], [], [...SIZES, ...SMALL]);
  await game.wait(1.2); // Dark for a second, because PAUSED takes its place
  await game.press('p');
  await check('pause', [...FLIGHT, 'RESUME', 'PAUSED', 'HOW TO PLAY'], [], [...SIZES, ...SMALL]);
  await game.press('p');

  await game.press('g');
  await game.click('3D'); // As it opens the first time. The warps before used the flat one
  await check('3D map', [...MAP, '2D', 'PAUSE'], BEHIND_MAP);
  await game.click('BETA');
  await check('3D map of a quadrant', [...MAP, '2D', 'PAUSE'], BEHIND_MAP);
  await game.click('ALL');
  await game.useFlatMap();
  await check('map', [...MAP, '3D', 'PAUSE'], BEHIND_MAP);
  await game.click('3D');
  await game.press('p');
  await check('paused map', [...MAP, '2D', 'RESUME', 'PAUSED'], BEHIND_MAP);
}
