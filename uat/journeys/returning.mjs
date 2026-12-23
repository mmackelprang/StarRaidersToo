/** Ships that were destroyed stay destroyed. iOS brings them back, because it never shortens enemyTypes */
import { SCOUT, DESTROYER, QUIET_GALAXY } from '../driver.mjs';

export const name = 'returning';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT, DESTROYER, SCOUT] } });
  await game.warpTo(65);
  await game.holdEnemy(0, [60, 0, -40]);
  await game.holdEnemy(1, [0, 0, -40]);
  await game.holdEnemy(2, [-60, 0, -40]);
  await game.press('Space');
  if (!await game.until(s => s.enemies.length === 2, 60)) throw new Error('The enemy was not hit');
  await game.warpTo(66);
  const state = await game.warpTo(65);
  game.expect('the two that were left are there', state.enemies.map(e => e.type).join() === '0,0', state.enemies.map(e => e.type));
}
