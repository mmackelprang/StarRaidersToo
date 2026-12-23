/** What the journeys 'touch-layout' and 'touch-screens' ask of every screen, on a phone and on a tablet */

const NONE = { top: 0, left: 0, right: 0, bottom: 0 };
export const SIZES = [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 1024, height: 768 },
  { width: 390, height: 844 },
  // As an iPhone with a notch and a home indicator
  { width: 844, height: 390, notch: { top: 0, left: 47, right: 47, bottom: 21 } },
  { width: 390, height: 844, notch: { top: 47, left: 0, right: 0, bottom: 34 } },
];

/** What there is besides the buttons in flight and on the map */
export const PARTS = {
  joystick: '#joystick-container', scanner: '.scanner-display', 'tactical display': '.tactical-display', alert: '.alert-text',
  enemies: '.enemy-indicator', message: '.message-text', crosshairs: '.crosshairs', PAUSED: '.pause-overlay', 'HUD line': '.hud-overlay',
  map: '.galactic-map-view', target: '.galactic-map-target', slider: '.galactic-map-overlay input', 'raid line': '.raid-line',
};
export const FLIGHT = ['FIRE', 'SHIELDS', 'VIEW', 'MAP', 'TAC', 'SPEED +', 'SPEED \u2212', 'joystick', 'scanner', 'tactical display', 'HUD line', 'crosshairs'];
export const MAP = ['ALPHA', 'BETA', 'GAMMA', 'DELTA', 'ALL', 'SHIELDS', 'ENGAGE WARP', 'CLOSE', 'map', 'target', 'slider'];
export const BEHIND_MAP = ['enemies', 'alert', 'message'];
/** Readouts and the labels of the flight buttons may be smaller than a text to read */
export const READOUT = 11;
/** These are not: they say that the game stands still, and how it goes on */
export const FONTS = { PAUSE: 14, RESUME: 14, PAUSED: 14 };

/** What is given by selector and every button that is shown: { name, x, y, right, bottom, font, isButton, spills } */
const measure = (page, parts, exceptions) => page.evaluate(([selectors, ignored]) => {
  const found = [
    ...Object.entries(selectors).flatMap(([name, selector]) => [...document.querySelectorAll(selector)].map(element => [name, element])),
    ...(selectors['HUD line'] ? [...document.querySelectorAll('.hud-overlay > span')] : []).map(element => [`HUD ${element.textContent}`, element]),
    ...[...document.querySelectorAll('button')].map(element => [element.textContent, element]),
  ].filter(([name]) => !ignored.includes(name));
  return found.filter(([, element]) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true })).map(([name, element]) => {
    const letters = document.createRange();
    letters.selectNodeContents(element);
    // LOADING fills the screen, and only its letters must be within it
    let { x, y, right, bottom } = (name === 'LOADING' ? letters : element).getBoundingClientRect();
    // Of a text that scrolls, the part that can be seen
    for (let around = element.parentElement; around; around = around.parentElement) {
      if (!/auto|scroll/.test(getComputedStyle(around).overflowY)) continue;
      const window = around.getBoundingClientRect();
      [x, y, right, bottom] = [Math.max(x, window.x), Math.max(y, window.y), Math.min(right, window.right), Math.min(bottom, window.bottom)];
    }
    const isButton = element.tagName === 'BUTTON';
    const spills = element.scrollWidth > element.clientWidth + 1 || (isButton && element.scrollHeight > element.clientHeight);
    const hasText = [...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
    const font = hasText ? parseFloat(getComputedStyle(element).fontSize) : null;
    return { name, x, y, right, bottom, font, isButton, spills };
  }).filter(({ x, y, right, bottom }) => right > x && bottom > y);
}, [parts, exceptions]);

/** What fades in does so on the clock of the browser, which the stepped clock may have left behind. At first it cannot be seen at all */
const fadesAreOver = page => page.evaluate(async () => {
  const fades = document.getAnimations().filter(a => a instanceof CSSTransition && a.transitionProperty === 'opacity');
  await Promise.all(fades.map(fade => fade.finished.catch(() => {}))); // One that is cancelled is over too
});

const inHud = name => name.startsWith('HUD');
const overlap = (a, b) => !(inHud(a.name) && inHud(b.name) && (a.name === 'HUD line' || b.name === 'HUD line'))
  && Math.min(a.right, b.right) - Math.max(a.x, b.x) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y) > 0.5;

function faults(found, { width, height, notch = NONE }, smallestFontOf) {
  const wrong = [];
  found.forEach((a, i) => {
    for (const b of found.slice(i + 1)) if (overlap(a, b)) wrong.push(`${a.name} and ${b.name}`);
    const isOutside = a.x < notch.left || a.y < notch.top || a.right > width - notch.right || a.bottom > height - notch.bottom;
    if (isOutside && a.name !== 'HUD line') wrong.push(`${a.name} is cut off`);
    if (a.isButton && (a.right - a.x < 43.5 || a.bottom - a.y < 43.5)) wrong.push(`${a.name} is smaller than 44 px`);
    if (a.spills) wrong.push(`the text does not fit on ${a.name}`);
    if (a.font !== null && a.font < smallestFontOf(a.name)) wrong.push(`${a.name} has letters of ${a.font} px`);
  });
  return wrong;
}

/** Turn the game into one on such a screen: { width, height, notch } */
export async function useScreen(game, { width, height, notch = NONE }) {
  await game.setNotch(notch);
  const now = game.page.viewportSize();
  if (now.width !== width || now.height !== height) await game.resize({ width, height });
  return game.step(1);
}

/**
 * At every size: what must be on the screen, readable, and nothing over anything else.
 * `smallestFont` is a number of pixels, and `fonts` has other ones for some names. `ignored` are names of things that this screen covers. `also(label)` can look at more at each size.
 */
export async function look(game, what, { parts, expected, smallestFont, fonts = {}, ignored = [], also, sizes = SIZES }) {
  for (const size of sizes) {
    await useScreen(game, size);
    await fadesAreOver(game.page);
    const found = await measure(game.page, parts, ignored);
    const missing = expected.filter(part => !found.some(({ name }) => name === part)).map(part => `no ${part}`);
    const label = `${what} at ${size.width} x ${size.height}${size.notch ? ' with a notch' : ''}`;
    const wrong = [...missing, ...faults(found, size, name => fonts[name] ?? smallestFont)];
    game.expect(`${label}: readable, and nothing overlaps or is cut off`, wrong.length === 0, wrong);
    await game.screenshot(label.replace(' at', ''));
    await also?.(label);
  }
}
