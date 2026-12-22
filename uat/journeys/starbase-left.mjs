/** Leaving before the repair is done must not repair the ship from a distance. iOS shows "Repairs aborted" */
import { QUIET_GALAXY } from '../driver.mjs';

export const name = 'starbase-left';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase' } });
  await game.warpTo(65);
  await game.setShip({ energyStore: 500 });
  await game.wait(4);
  const there = await game.shows('Standby for repairs') && (await game.state()).repairBeam;
  await game.engageWarp(66);
  game.expect('a warp takes message and beam away', there && !await game.shows('Standby') && !(await game.state()).repairBeam, await game.text());
  await game.wait(7.2);
  const state = await game.wait(2);
  game.expect('leaving early means no repair', state.energy < 600, state.energy);
}
