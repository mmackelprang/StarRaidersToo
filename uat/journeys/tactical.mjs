/** iOS: toggleTacticalDisplay(), updateTactical(), Scanner.swift */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'tactical';

/** Headings run from 0 to 360, so a turn to the other side ends at 360 less that angle */
const isATurnOf = (angle, heading) => [angle, 360 - angle].some(a => Math.abs(heading - a) < 1);

/** Is there a dot of this colour in this half of the scanner? Its middle is at 70, 295 */
const hasDot = async (game, half, colour) =>
  (await game.colours({ x: 10, y: half === 'ahead' ? 235 : 297, width: 120, height: 58 })).filter(c => c === colour).length > 5;
const RED = 0xff3333;
const YELLOW = 0xffff00;

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT], 66: [SCOUT, SCOUT] } });
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -50]);
  game.expect('it is hidden at first', !await game.shows('Enemies In Sector'), await game.text());
  await game.press('t');
  await game.press('0');
  await game.holdEnemy(0, [0, 0, -50]);
  let state = await game.step(2);
  await game.screenshot('tactical');
  const text = await game.text();
  game.expect('T shows shields, energy and enemies', /Shields: DOWN[\s\S]*Energy: \d+[\s\S]*Enemies In Sector: 1/.test(text), text);
  game.expect('and the distance to the target', /DISTANCE TO TARGET - 50/.test(text), text);
  game.expect('the scanner shows the enemy', state.scannerBlips === 1, `${state.scannerBlips} blips`);
  const grid = (await game.colours({ x: 10, y: 235, width: 120, height: 120 }))
    .filter(c => c >> 16 < 40 && (c & 255) < 40 && ((c >> 8) & 255) > 120 && ((c >> 8) & 255) < 160).length;
  game.expect('cross and range ring can be seen, darker than the dots', grid > 250, `${grid} pixels`);
  await game.hold('d', 30);
  await game.step(1);
  const phi = Number((await game.text()).match(/[\u0278\u03c6]: (-?[\d.]+)/i)?.[1]);
  game.expect('phi follows a turn', isATurnOf(13.75, phi), phi);
  await game.hold('a', 30);
  await game.hold('w', 30);
  await game.step(1);
  const theta = Number((await game.text()).match(/[\u0398\u03b8]: (-?[\d.]+)/i)?.[1]);
  game.expect('theta follows a pitch', isATurnOf(13.75, theta), theta);
  await game.hold('s', 30);

  await game.engageWarp(66);
  await game.wait(1);
  game.expect('it is hidden during a warp', !await game.shows('Enemies In Sector'), await game.text());
  await game.wait(6.2);
  await game.press('0');
  await game.holdEnemy(0, [-15, 0, -45]);
  await game.holdEnemy(1, [30, 0, 40]);
  state = await game.step(2);
  game.expect('and comes back with the enemies of the new sector', state.scannerBlips === 2, `${state.scannerBlips} blips`);
  await game.screenshot('ahead-left-and-behind-right');
  game.expect('the enemy on the screen is a red dot, up', await hasDot(game, 'ahead', RED) && !await hasDot(game, 'behind', RED), 'see the screenshot');
  game.expect('the one behind is a yellow dot, down', await hasDot(game, 'behind', YELLOW) && !await hasDot(game, 'ahead', YELLOW), 'see the screenshot');
  await game.hold('d', 60);
  await game.step(1);
  await game.screenshot('turned-right');
  game.expect('a turn takes it off the screen: a yellow dot, still up', await hasDot(game, 'ahead', YELLOW) && !await hasDot(game, 'ahead', RED), 'see the screenshot');
  await game.hold('a', 60);
  await game.press('v');
  await game.screenshot('aft-view');
  game.expect('in the aft view ahead stays up, and the one behind is red', await hasDot(game, 'behind', RED) && await hasDot(game, 'ahead', YELLOW), 'see the screenshot');
  await game.press('g');
  await game.step(1);
  await game.screenshot('map');
  game.expect('the map covers it', !await game.shows('Enemies In Sector') && !await game.page.locator('.scanner-display').isVisible(), await game.text());
  await game.press('g');
  await game.step(1);
  game.expect('and it is there again after the map', await game.shows('Enemies In Sector: 2') && await game.page.locator('.scanner-display').isVisible(), await game.text());
  await game.press('t');
  game.expect('T hides it again', !await game.shows('Enemies In Sector'), await game.text());
}
