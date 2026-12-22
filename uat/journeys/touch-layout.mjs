/** On a phone everything must be readable and within reach: nothing lies over anything else */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'touch-layout';
export const slow = 1;
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

const NONE = { top: 0, left: 0, right: 0, bottom: 0 };
const SIZES = [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  // As an iPhone with a notch and a home indicator
  { width: 844, height: 390, notch: { top: 0, left: 47, right: 47, bottom: 21 } },
  { width: 390, height: 844, notch: { top: 47, left: 0, right: 0, bottom: 34 } },
];

/** Every button that is shown, and the other parts of the screen: { name, x, y, right, bottom } */
const boxes = page => page.evaluate(() => {
  const parts = {
    joystick: '#joystick-container', scanner: '.scanner-display', 'tactical display': '.tactical-display', alert: '.alert-text',
    enemies: '.enemy-indicator', message: '.message-text', crosshairs: '.crosshairs', PAUSED: '.pause-overlay',
    map: '.galactic-map-view', target: '.galactic-map-target', slider: '.galactic-map-overlay input',
  };
  const isMapOpen = document.querySelector('.galactic-map-overlay')?.checkVisibility();
  const behindMap = ['enemies', 'alert', 'message'];
  const found = [
    ...Object.entries(parts).filter(([name]) => !(isMapOpen && behindMap.includes(name)))
      .flatMap(([name, selector]) => [...document.querySelectorAll(selector)].map(element => [name, element])),
    ...[...document.querySelectorAll('.hud-overlay')].map(element => ['HUD line', element]),
    ...[...document.querySelectorAll('.hud-overlay > span')].map(element => [`HUD ${element.textContent}`, element]),
    ...[...document.querySelectorAll('button')].map(element => [element.textContent, element]),
  ];
  return found.filter(([, element]) => element.checkVisibility({ visibilityProperty: true })).map(([name, element]) => {
    const { x, y, right, bottom } = element.getBoundingClientRect();
    const spills = element.tagName === 'BUTTON' && (element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight);
    return { name, x, y, right, bottom, isButton: element.tagName === 'BUTTON', spills };
  }).filter(({ x, y, right, bottom }) => right > x && bottom > y);
});

const inHud = name => name.startsWith('HUD');
const overlap = (a, b) => !(inHud(a.name) && inHud(b.name) && (a.name === 'HUD line' || b.name === 'HUD line'))
  && Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5;

function faults(found, { width, height, notch = NONE }) {
  const wrong = [];
  found.forEach((a, i) => {
    for (const b of found.slice(i + 1)) if (overlap(a, b)) wrong.push(`${a.name} and ${b.name}`);
    const isOutside = a.x < notch.left || a.y < notch.top || a.right > width - notch.right || a.bottom > height - notch.bottom;
    if (isOutside && a.name !== 'HUD line') wrong.push(`${a.name} is cut off`);
    if (a.isButton && (a.right - a.x < 43.5 || a.bottom - a.y < 43.5)) wrong.push(`${a.name} is smaller than 44 px`);
    if (a.spills) wrong.push(`the text does not fit on ${a.name}`);
  });
  return wrong;
}

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase', 66: [SCOUT, SCOUT, SCOUT] } });
  /** At every size: what must be on the screen, and nothing over anything else */
  const look = async (what, expected) => {
    for (const size of SIZES) {
      await game.setNotch(size.notch ?? NONE);
      const now = game.page.viewportSize();
      if (now.width !== size.width || now.height !== size.height) await game.resize({ width: size.width, height: size.height });
      await game.step(1);
      const found = await boxes(game.page);
      const missing = expected.filter(part => !found.some(({ name }) => name === part)).map(part => `no ${part}`);
      const label = `${size.width} x ${size.height}${size.notch ? ' with a notch' : ''}`;
      const wrong = [...missing, ...faults(found, size)];
      game.expect(`${what} at ${label}: nothing overlaps or is cut off`, wrong.length === 0, wrong);
      await game.screenshot(`${what} ${label}`);
    }
  };
  const FLIGHT = ['FIRE', 'SHIELDS', 'VIEW', 'MAP', 'TAC', 'SPEED +', 'SPEED \u2212', 'joystick', 'scanner', 'tactical display', 'HUD line', 'crosshairs'];

  await game.press('t');
  await game.warpTo(65);
  await game.wait(4.5);
  await look('repair', [...FLIGHT, 'PAUSE', 'message', 'enemies']);

  await game.warpTo(66);
  for (let i = 0; i < 3; i++) await game.holdEnemy(i, [(i - 1) * 30, 0, -200]);
  await game.press('0');
  await game.press('f');
  await game.setShip({ shieldStrength: 1 });
  await game.holdEnemy(0, [0, 0, -30]);
  await game.orderEnemyToFire(0);
  await game.step(1);
  if (!await game.until(s => !s.shieldsUp, 100)) throw new Error('The shields did not fail');
  await look('alarm', [...FLIGHT, 'PAUSE', 'alert', 'enemies']);
  await game.wait(1.2); // Dark for a second, because PAUSED takes its place
  await game.press('p');
  await look('pause', [...FLIGHT, 'RESUME', 'PAUSED']);
  await game.press('p');

  await game.press('g');
  const MAP = ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'ALL', 'SHIELDS', 'ENGAGE WARP', 'CLOSE', 'map', 'target', 'slider'];
  await look('map', [...MAP, '3D', 'PAUSE']);
  await game.click('3D');
  await look('3D map', [...MAP, '2D', 'PAUSE']);
  await game.press('p');
  await look('paused map', [...MAP, '2D', 'RESUME', 'PAUSED']);
}
