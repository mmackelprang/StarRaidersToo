/** The line about an attack on a small phone, where the most is on the screen: nothing lies over anything else */
import { SCOUT } from '../driver.mjs';
import { BEHIND_MAP, FLIGHT, FONTS, look, MAP, PARTS, READOUT, useScreen } from '../lib/layout.mjs';
import { targetOnMap } from '../lib/map.mjs';

export const name = 'raid-touch';
export const slow = 45;
const SIDEWAYS = { width: 667, height: 375 };
export const context = { hasTouch: true, isMobile: true, viewport: SIDEWAYS };

/** The smallest one on its side, and an upright one whose browser shows its address bar */
const [SMALLEST, LOW] = [{ width: 568, height: 320 }, { width: 375, height: 553 }];
const SIZES = [SIDEWAYS, { width: 375, height: 667 }, SMALLEST, LOW];
/** Gamma 32 and, next to it, Gamma 31: no names are longer */
const GALAXY = { 95: 'starbase', 93: [SCOUT], 65: 'starbase', 66: Array(7).fill(SCOUT), 127: 'starbase', 110: [SCOUT] };

export async function run(game) {
  await game.start({ difficulty: 'Zylon Lord', galaxy: GALAXY });
  // The letters of an iPhone, which are wider than those of most other systems
  await game.page.addStyleTag({ content: ".raid-line { font-family: 'Courier New', monospace !important; }" });

  // A finger turns the map in 3D while the fleet moves
  await game.tap(/^map/i);
  await game.beginRaid(93, 95);
  let state = await game.wait(15.5);
  const { target } = state;
  const { x, y } = await game.middleOf(game.page.locator('.galactic-map-view'));
  const places = [];
  const see = async () => {
    await game.page.waitForTimeout(50); // Chrome tells the page of a finger that moves only at its own next frame
    await game.step(1);
    places.push(await targetOnMap(game));
  };
  await game.fingers({ thumb: { x, y } });
  await see();
  await game.fingers({ thumb: { x: x + 20, y } });
  await see();
  if (!await game.until(s => s.raids[0].fleet === 94, 60)) throw new Error('The fleet did not move');
  await see();
  await game.fingers({ thumb: { x: x + 40, y } });
  await see();
  state = await game.fingers({});
  const across = places.map(place => place?.[0]);
  game.expect('a finger goes on turning the 3D map while a fleet moves, and chooses nothing',
    state.raids[0].fleet === 94 && state.target === target && across[1] !== across[0] && Math.abs(across[2] - across[1]) <= 1
    && Math.sign(across[3] - across[2]) === Math.sign(across[1] - across[0]) && Math.abs(across[3] - across[2]) > 5, { places, target: state.target });
  await game.tap(/^2D$/);
  await game.tap(game.page.locator('.classic-map > div').nth(65));
  await game.tap(/^close$/i);
  await game.tap(/^tac/i);

  const check = (what, expected, options = {}) => look(game, what, {
    sizes: SIZES, parts: PARTS, expected: [...expected, 'raid line', 'PAUSE'], smallestFont: READOUT, fonts: FONTS, ...options,
    also: async label => {
      const [line, box] = [await game.raidLine(), await game.page.locator('.raid-line').boundingBox()];
      game.expect(`${label}: the line has all its words, on two lines at most`,
        /^STARBASE GAMMA 32 UNDER ATTACK FROM GAMMA 31 (! )?0:\d\d$/.test(line) && box.height <= 36, [line, box]);
    },
  });

  await game.tap(/^map/i);
  await game.tap(/^engage warp$/i);
  await game.wait(7.2);
  await game.wait(4.5);
  await check('attack during a repair', [...FLIGHT, 'message', 'enemies']);

  await useScreen(game, SIDEWAYS);
  await game.warpTo(66);
  await game.press('0');
  for (let i = 0; i < 7; i++) await game.holdEnemy(i, [(i - 3) * 30, 0, -200]);
  await game.tap(/^shields/i);
  await game.setShip({ shieldStrength: 1 });
  await game.holdEnemy(0, [0, 0, -30]);
  await game.orderEnemyToFire(0);
  await game.step(1);
  if (!await game.until(s => !s.shieldsUp, 100)) throw new Error('The shields did not fail');
  await check('attack and shield failure', [...FLIGHT, 'alert', 'enemies']);

  await useScreen(game, SIDEWAYS);
  await game.tap(/^map/i);
  // The 3D map has no edge that could be covered, and the flat one is what the player sees of its space
  await check('attack over the map', [...MAP, '3D'], { ignored: BEHIND_MAP, parts: { ...PARTS, map: '.classic-map' } });
  await game.tap(/^3D$/);
  await check('attack over the 3D map', [...MAP.filter(part => part !== 'map'), '2D'], { ignored: [...BEHIND_MAP, 'map'] });
  await game.tap(/^close$/i);

  // God mode, on by touch
  await useScreen(game, LOW);
  for (let i = 0; i < 5; i++) await game.tap(game.page.locator('.scanner-display'));
  for (const [i, place] of [[-60, 0, 10], [60, 5, 10], [0, 60, 10], [0, 0, 60], [15, 5, 60], [0, -60, 10], [-10, -30, 40]].entries()) await game.holdEnemy(i, place);
  await game.step(60); // Until the arrows have glided to their places
  const arrows = await game.page.locator('.enemy-arrow').count();
  game.expect('god mode has an arrow for each of 7 enemies out of the view', arrows === 7, arrows);
  // Below the line there is no room for 7 but around the crosshairs, whose tip an arrow may touch
  await check('attack and arrows', [...FLIGHT.filter(part => part !== 'crosshairs'), 'arrow'],
    { sizes: [LOW], parts: { ...PARTS, arrow: '.enemy-arrow' }, ignored: ['crosshairs', 'alert'] });
}
