/** iOS: toggleView(), fireAftTorp() */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'aft-view';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.warpTo(65);
  let state = await game.press('v');
  game.expect('V looks behind', state.view === 'aftView', state.view);
  await game.holdEnemy(0, [0, 2, 40]);
  await game.step(2);
  await game.screenshot('enemy-behind');
  await game.press('Space');
  state = await game.step(5);
  const backwards = game.expect('aft torpedoes fly backwards', state.torpedoes[0]?.position[2] > 0, state.torpedoes);
  const killed = await game.until(s => s.enemies.length === 0, 60);
  if (backwards) game.expect('they hit an enemy behind', killed, 'the enemy is still there');
  else game.cannotCheck('they hit an enemy behind', 'aft torpedoes fly backwards');
  state = await game.press('v');
  game.expect('V looks ahead again', state.view === 'foreView', state.view);
}
