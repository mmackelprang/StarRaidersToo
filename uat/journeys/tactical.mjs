/** iOS: toggleTacticalDisplay(), updateTactical(), Scanner.swift */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'tactical';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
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
  await game.hold('d', 30);
  await game.step(1);
  const phi = Number((await game.text()).match(/[\u0278\u03c6]: (-?[\d.]+)/i)?.[1]);
  game.expect('phi follows a turn', Math.abs(Math.abs(phi) - 13.75) < 1, phi);
  await game.hold('a', 30);
  await game.hold('w', 30);
  await game.step(1);
  const theta = Number((await game.text()).match(/[\u0398\u03b8]: (-?[\d.]+)/i)?.[1]);
  game.expect('theta follows a pitch', Math.abs(Math.abs(theta) - 13.75) < 1, theta);
  await game.press('t');
  game.expect('T hides it again', !await game.shows('Enemies In Sector'), await game.text());
}
