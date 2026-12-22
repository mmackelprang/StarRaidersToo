/** Leaving before the repair is done must not repair the ship from a distance. iOS shows "Repairs aborted" */
import { QUIET_GALAXY } from '../driver.mjs';

export const name = 'starbase-left';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase' } });
  await game.warpTo(65);
  await game.setShip({ energyStore: 500 });
  await game.warpTo(66);
  const state = await game.wait(2);
  game.expect('leaving early means no repair', state.energy < 600, state.energy);
}
