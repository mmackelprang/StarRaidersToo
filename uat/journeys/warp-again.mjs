/** Warping on within a second after arrival: the skipped sector must not appear in the tunnel */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'warp-again';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.engageWarp(65);
  await game.wait(6.1);
  let state = await game.engageWarp(67);
  if (!state.warping || state.sector !== 65) throw new Error('The second warp did not start in time');
  state = await game.wait(1.5);
  game.expect('no enemies in the warp tunnel', state.warping && state.enemies.length === 0, state.enemies);
  await game.wait(6);
  state = await game.wait(1.1);
  game.expect('the empty sector is empty', state.sector === 67 && state.enemies.length === 0, state.enemies);
}
