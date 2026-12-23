/** iOS: populateSector() case .starbase, ZylonStation.beginRepair(), and TelemetryPlayer.writeMessage(): 0.097 s a letter */
import { QUIET_GALAXY } from '../driver.mjs';

export const name = 'starbase';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: 'starbase' } });
  await game.hold('d', 150);
  await game.hold('w', 40);
  await game.engageWarp(65);
  await game.wait(6.5);
  let state = await game.until(s => s.station, 60);
  if (!state) throw new Error('No starbase appeared within a second');
  const steps = () => game.page.evaluate(() => window.__uat.steps());
  const appeared = await steps();
  /** Play until so many seconds after the starbase appeared */
  const at = async seconds => game.step(appeared + Math.round(seconds * 60) - await steps());
  await game.setShip({ energyStore: 500, shieldStrength: 20 });
  game.expect('a starbase waits, and the ship stops', state.station && state.speed === 0, { station: state.station, speed: state.speed });
  game.expect('it is straight ahead, whichever way the ship turned before', state.station?.[2] < -40, state.station);
  await game.sounds();
  await at(1.9);
  game.expect('at first the computer says nothing', !await game.shows('Sta'), await game.text());
  await at(3.2);
  game.expect('then it types, with a rattle', await game.shows('Standby') && !await game.shows('Standby for repairs')
    && (await game.sounds()).includes('wopr'), await game.text());
  const below = { x: 470, y: 380, width: 20, height: 100 };
  const [red, , blue] = await game.colour(below);
  state = await at(4.2);
  game.expect('"Standby for repairs" is shown', await game.shows('Standby for repairs'), await game.text());
  game.expect('the repair beam is seen', state.repairBeam, 'no node named repairBeam');
  await game.step(1); // The browser prepares the beam when it is drawn for the first time
  await game.page.waitForTimeout(200);
  await game.step(1);
  const [redNow, , blueNow] = await game.colour(below);
  game.expect('and drawn, from the station down to the ship', redNow + blueNow > red + blue + 20, { before: [red, blue], now: [redNow, blueNow] });
  await game.screenshot('repairing');
  game.expect('nothing is repaired yet', state.energy < 600, state.energy);
  await game.hold('ArrowRight', 25);
  await game.screenshot('turned');
  await game.hold('ArrowLeft', 25);
  await game.hold('ArrowUp', 25);
  await game.screenshot('pitched up');
  await game.hold('ArrowDown', 50);
  await game.screenshot('pitched down');
  await game.hold('ArrowUp', 25);
  state = await at(7.9);
  game.expect('nor just before 8 seconds', state.energy < 600 && !(await game.sounds()).includes('refuelComplete'), state.energy);
  state = await at(8.4);
  game.expect('after 8 seconds energy and shields are full', state.energy > 9990 && state.shieldStrength === 100, [state.energy, state.shieldStrength]);
  game.expect('with a sound', (await game.sounds()).includes('refuelComplete'), 'no refuelComplete');
  await at(9.8); // The last letter comes at 9.65
  game.expect('"Repairs completed" is shown', await game.shows('Repairs completed'), await game.text());
  await game.screenshot('repaired');
  game.expect('and stays for 4 seconds, with the beam', (await at(11.9)).repairBeam && await game.shows('Repairs completed'), await game.text());
  state = await at(12.1);
  game.expect('after 12 seconds message and beam are gone', !await game.shows('Repairs') && !state.repairBeam, [await game.text(), state.repairBeam]);
  await game.press('t');
  await game.step(2);
  await game.screenshot('scanner');
  // The upper half of the scanner, whose middle is at 70, 295
  const diamond = (await game.colours({ x: 10, y: 235, width: 120, height: 58 })).filter(c => c === 0x3399ff).length;
  game.expect('the scanner shows the starbase ahead, as blue as the map', state.station && diamond > 25, `${diamond} blue pixels`);
}
