/** On a phone everything in flight and on the map must be within reach. The other screens: 'touch-screens' */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { look, SIZES } from '../lib/layout.mjs';

export const name = 'touch-layout';
export const slow = 75;
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

const PARTS = {
  joystick: '#joystick-container', scanner: '.scanner-display', 'tactical display': '.tactical-display', alert: '.alert-text',
  enemies: '.enemy-indicator', message: '.message-text', crosshairs: '.crosshairs', PAUSED: '.pause-overlay', 'HUD line': '.hud-overlay',
  map: '.galactic-map-view', target: '.galactic-map-target', slider: '.galactic-map-overlay input',
};
/** Small phones, upright and on their side. Only in flight, where the most things are on the screen at once */
const SMALL = [{ width: 320, height: 568 }, { width: 360, height: 640 }, { width: 568, height: 320 }, { width: 640, height: 360 }];
const BEHIND_MAP = ['enemies', 'alert', 'message'];
/** Readouts and the labels of the flight buttons may be smaller than a text to read */
const READOUT = 11;
/** These are not: they say that the game stands still, and how it goes on */
const FONTS = { PAUSE: 14, RESUME: 14, PAUSED: 14 };

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase', 66: [SCOUT, SCOUT, SCOUT] } });
  const check = (what, expected, ignored, sizes) => look(game, what, { sizes, parts: PARTS, expected, ignored, smallestFont: READOUT, fonts: FONTS });
  const FLIGHT = ['FIRE', 'SHIELDS', 'VIEW', 'MAP', 'TAC', 'SPEED +', 'SPEED \u2212', 'joystick', 'scanner', 'tactical display', 'HUD line', 'crosshairs'];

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
  await check('pause', [...FLIGHT, 'RESUME', 'PAUSED'], [], [...SIZES, ...SMALL]);
  await game.press('p');

  await game.press('g');
  const MAP = ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'ALL', 'SHIELDS', 'ENGAGE WARP', 'CLOSE', 'map', 'target', 'slider'];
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
