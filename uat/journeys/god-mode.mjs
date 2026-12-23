/** The owner's wish: a hidden mode in which nobody can lose. Its switch and all it does are in docs/uat/README.md */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { look, SIZES, useScreen } from '../lib/layout.mjs';

export const name = 'god-mode';
export const slow = 1;
export const context = { hasTouch: true, isMobile: true, viewport: SIZES[0] };

const BASES = Object.entries(QUIET_GALAXY).filter(([, setup]) => setup === 'starbase').map(([sector]) => Number(sector));
/** Enemies everywhere around the starbases */
const FULL = { ...Object.fromEntries(Array.from({ length: 128 }, (_, i) => [i, [SCOUT]])), ...QUIET_GALAXY, 65: Array(7).fill(SCOUT), 66: [SCOUT, SCOUT], 67: 'starbase' };
const BEHIND = [0, 0, 60];

const PARTS = {
  arrow: '.enemy-arrow', joystick: '#joystick-container', scanner: '.scanner-display', 'tactical display': '.tactical-display',
  enemies: '.enemy-indicator', crosshairs: '.crosshairs', 'HUD line': '.hud-overlay',
};

async function type(game) {
  for (const letter of 'zylon') await game.press(letter);
  return game.state();
}

/** Marks and arrows as they are drawn: the middle of the symbol, its angle clockwise from up, and its number */
const marks = game => game.page.evaluate(() => [...document.querySelectorAll('.enemy-mark, .enemy-arrow')].map(element => {
  const { x, y } = element.getBoundingClientRect();
  const [, arrow, lock] = element.children;
  const { a, b } = new DOMMatrix(getComputedStyle(arrow).transform);
  return {
    kind: element.className.replace('enemy-', ''), x: x + 18, y: y + 15, angle: Math.round(Math.atan2(b, a) * 180 / Math.PI),
    number: Number(element.textContent), locked: lock.style.display !== 'none',
  };
}));

export async function run(game) {
  let state = await game.start({ galaxy: FULL });
  const quiet = ({ energy, godMode, stars, ...rest }) => JSON.stringify(rest);
  await game.press('0');
  await game.sounds();
  const before = await game.state();
  state = await type(game);
  const sounds = await game.sounds();
  game.expect('the word switches it on with a sound of its own, and does nothing else',
    state.godMode && sounds.length === 1 && sounds[0] === 'proximateImprobabilityDriveDetected' && quiet(state) === quiet(before), { on: state.godMode, sounds });
  const diamond = game.page.locator('.hud-diamond');
  game.expect('a small diamond on the HUD shows it', await diamond.isVisible(), 'no diamond');

  await game.press('t');
  const tap5 = async () => {
    for (let i = 0; i < 5; i++) await game.tap(game.page.locator('.scanner-display'));
    return game.state();
  };
  const off = await tap5();
  const diamondWhenOff = await diamond.isVisible();
  await game.press('p');
  const on = await tap5();
  await game.press('p');
  game.expect('five taps on the scanner switch it off, and on again, also in a pause', !off.godMode && !diamondWhenOff && on.godMode && on.paused, [off.godMode, on.godMode]);

  // Arrows
  await game.warpTo(65);
  await game.press('0');
  const place = async (...places) => {
    for (let i = 0; i < 7; i++) await game.holdEnemy(i, places[i] ?? BEHIND);
    return game.step(60); // Until the arrows have glided to their places
  };
  await place([-60, 0, -10], [60, 5, -10], [0, 60, -10], BEHIND, [0, 0, -60], [15, 5, -60], [-60, 30, 60]);
  const names = ['VIEW', 'FIRE', 'SHIELDS', 'MAP', 'TAC', 'SPEED +', 'SPEED \u2212', 'PAUSE'];
  await look(game, 'arrows', { parts: PARTS, expected: [...names, 'arrow', 'scanner', 'tactical display', 'joystick'], smallestFont: 11, fonts: { PAUSE: 14 } });
  await place(...Array(7).fill([60, 5, -10]));
  await look(game, 'seven arrows on one side', { parts: PARTS, expected: [...names, 'arrow'], smallestFont: 11, fonts: { PAUSE: 14 } });
  await useScreen(game, SIZES[0]);

  // In the aft view the player looks over the tail: up there is the nose going down
  const turns = [
    { where: 'on the left', at: [-60, 0, 10], angle: -90, key: 'a' },
    { where: 'on the right', at: [60, 0, 10], angle: 90, key: 'd' },
    { where: 'above', at: [0, 60, 10], angle: 0, key: 's' },
    { where: 'below', at: [0, -60, 10], angle: 180, key: 'w' },
    { where: 'straight behind', at: [0, 0, 60], angle: 90, key: 'd' },
    { where: 'on the left, looking aft', at: [60, 0, -10], angle: -90, key: 'a', aft: true },
    { where: 'above, looking aft', at: [0, 60, -10], angle: 0, key: 'w', aft: true },
  ];
  for (const { where, at, angle, key, aft } of turns) {
    if (aft) await game.press('v');
    await place(...Array(7).fill(at));
    const arrows = await marks(game);
    await game.page.keyboard.down(key);
    let turned = 0;
    while (turned < 420 && (await marks(game)).some(({ kind }) => kind === 'arrow')) {
      await game.step(20);
      turned += 20;
    }
    await game.page.keyboard.up(key);
    const seen = await marks(game);
    game.expect(`an arrow points to an enemy ${where}, and the turn it asks for brings it into view`,
      arrows.length === 7 && arrows.every(a => a.kind === 'arrow' && Math.abs(Math.abs(a.angle) - Math.abs(angle)) < 3 && Math.sign(a.angle) * Math.sign(angle) >= 0)
      && seen.every(({ kind }) => kind === 'mark'), { arrows: arrows.slice(0, 2), seen: seen.slice(0, 2), turned });
    if (aft) await game.press('v');
  }

  // Hits
  await place([0, 0, -12], ...Array(6).fill([0, 0, 80]));
  await game.sounds();
  const unharmed = await game.state();
  for (let i = 0; i < 20; i++) {
    await game.orderEnemyToFire(0);
    state = await game.step(25);
  }
  const heard = (await game.sounds()).filter(sound => sound === 'hullHit').length;
  game.expect('20 hits without shields cost nothing, but are heard',
    heard === 20 && !state.gameOver && state.energy === unharmed.energy && state.shieldStrength === 100, { heard, over: state.gameOver, energy: state.energy });

  // Torpedoes at enemies that fly as they like
  await game.warpTo(66);
  await game.press('0');
  let aside = null;
  for (let i = 0; i < 400 && !aside; i++) {
    state = await game.step(5);
    aside = (await marks(game)).find(({ kind, x, y }) => kind === 'mark' && Math.hypot(x - 333, y - 187) > 110);
    if ((await marks(game)).some(({ kind, x, y }) => kind === 'mark' && Math.hypot(x - 333, y - 187) < 60)) aside = null;
  }
  if (!aside) throw new Error('No enemy flew far beside the crosshairs');
  await game.press('Space');
  const locked = (await marks(game)).filter(mark => mark.locked).length;
  const hit = await game.until(s => s.enemies.length === 1, 140);
  game.expect('a torpedo fired well beside a moving enemy follows it and hits', locked === 1 && hit, { aside, locked, enemies: (await game.state()).enemies });

  // Starbases
  await game.warpTo(67);
  for (let i = 0; i < 3; i++) await game.press('Space');
  state = await game.wait(2);
  game.expect('a starbase takes no harm from torpedoes of the player', state.torpedoes.length === 0 && state.station && state.galaxy[67].type === 'starbase', state.galaxy[67]);
  state = await game.wait(60);
  game.expect('and none is lost in a galaxy full of enemies', [...BASES, 67].every(i => state.galaxy[i].type === 'starbase') && !state.gameOver, BASES.map(i => state.galaxy[i].type));

  // Off
  await game.setGalaxy({ ...QUIET_GALAXY, 65: [SCOUT] });
  await game.sounds();
  state = await type(game);
  game.expect('the word switches it off, with another sound', !state.godMode && (await game.sounds()).includes('gridwarpGovernorMalfunction') && !await diamond.isVisible(), state.godMode);
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  await game.step(2);
  const left = await marks(game);
  await game.orderEnemyToFire(0);
  state = await game.until(s => s.gameOver, 100);
  game.expect('then there are no marks, and a hit without shields ends the game as always', state && left.length === 0, { left, over: Boolean(state) });
}
