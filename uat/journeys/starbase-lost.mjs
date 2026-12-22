/** iOS: stationBoom(), "Repairs aborted", "All is lost" */
import { SCOUT } from '../driver.mjs';

export const name = 'starbase-lost';

export async function run(game) {
  await game.start({ galaxy: { 65: 'starbase', 66: 'starbase', 110: [SCOUT] } });
  await game.warpTo(65);
  await game.setShip({ energyStore: 500 });
  await game.sounds();
  await game.press('Space');
  let state = await game.until(s => !s.station, 60);
  game.expect('the repair is aborted with a sound', (await game.sounds()).includes('alert'), 'no alert');
  game.expect('shooting the starbase destroys it', state && state.galaxy[65].type === 'empty', await game.state());
  game.expect('the game goes on while another is left', state && !state.gameOver, state?.gameOver);
  state = await game.wait(2);
  game.expect('and the message says so', await game.shows('Repairs aborted') && !state.repairBeam, await game.text());
  game.expect('the computer calls it a bad idea', (await game.sounds()).includes('badIdea'), 'no badIdea');
  state = await game.wait(8);
  game.expect('a destroyed starbase repairs nothing', state.energy < 600, state.energy);

  await game.warpTo(66);
  await game.press('Space');
  state = await game.until(s => !s.playing || s.gameOver, 60);
  game.expect('losing the last starbase ends the game', state, await game.state());
  await game.wait(12);
  const text = (await game.text()).replace(/\s+/g, ' ');
  game.expect('and the cause is told', text.includes('All is lost. Zylon outposts destroyed'), text);
}
