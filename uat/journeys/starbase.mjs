/** iOS: populateSector() case .starbase, ZylonStation.beginRepair() */
import { QUIET_GALAXY } from '../driver.mjs';

export const name = 'starbase';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase' } });
  await game.hold('d', 150);
  let state = await game.warpTo(65);
  await game.setShip({ energyStore: 500, shieldStrength: 20 });
  game.expect('a starbase waits, and the ship stops', state.station && state.speed === 0, { station: state.station, speed: state.speed });
  game.expect('it is straight ahead, whichever way the ship turned before', state.station?.[2] < -40, state.station);
  await game.sounds();
  await game.wait(3);
  game.expect('"Standby for repairs" is shown', await game.shows('Standby for repairs'), await game.text());
  state = await game.wait(1);
  game.expect('the repair beam is seen', state.repairBeam, 'no node named repairBeam');
  await game.screenshot('repairing');
  game.expect('nothing is repaired yet', state.energy < 600, state.energy);
  state = await game.wait(5);
  game.expect('after 8 seconds energy and shields are full', state.energy > 9990 && state.shieldStrength === 100, [state.energy, state.shieldStrength]);
  game.expect('with a sound', (await game.sounds()).includes('refuelComplete'), 'no refuelComplete');
  game.expect('"Repairs completed" is shown', await game.shows('Repairs completed'), await game.text());
}
