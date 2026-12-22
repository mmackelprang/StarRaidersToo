/** Two torpedoes that reach a ship in the same frame destroy one ship, not two */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'double-hit';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT, SCOUT] } });
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -40]);
  await game.holdEnemy(1, [60, 0, -40]);
  for (let i = 0; i < 2; i++) await game.page.keyboard.down('Space'); // Within one frame
  await game.page.keyboard.up('Space');
  const fired = await game.step(1);
  if (fired.torpedoes.length !== 2) throw new Error('The two torpedoes were not fired together');
  const state = await game.until(s => s.enemies.length < 2, 60);
  game.expect('one ship is left', state?.enemies.length === 1, state?.enemies);
  game.expect('and the galaxy knows it', state?.galaxy[65].ships === 1, state?.galaxy[65]);
}
