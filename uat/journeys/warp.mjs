/** iOS: gridWarp(), performWarp(), enterSector(). The only journey that draws the whole tunnel */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'warp';
export const slow = 2;

export async function run(game) {
  await game.start({ difficulty: 'Pilot', galaxy: { ...QUIET_GALAXY, 75: [SCOUT] } });
  await game.press('4');
  await game.press('v');
  await game.sounds();
  const before = await game.state();
  let state = await game.engageWarp(75);
  game.expect('Enter on the map starts the warp', state.warping, state);
  game.expect('it costs the distance times the difficulty', before.energy - state.energy >= 22 && before.energy - state.energy <= 23, before.energy - state.energy);
  game.expect('the view turns ahead', state.view === 'foreView', state.view);
  await game.press('2');
  state = await game.press('Space');
  game.expect('speed keys and torpedoes do nothing during the warp', state.speed === 9 && state.torpedoes.length === 0, state.speed);
  state = await game.press('f');
  game.expect('nor do shields', !state.shieldsUp, state.shieldsUp);
  await game.wait(1);
  await game.screenshot('tunnel');
  await game.wait(4);
  state = await game.state();
  game.expect('it lasts 6 seconds', state.warping, 'over after 5');
  state = await game.wait(1.2);
  game.expect('then the ship arrives, at its old speed', !state.warping && state.sector === 75 && state.speed === 4, [state.sector, state.speed]);
  game.expect('the HUD names the sector', await game.shows('SEC:G12'), await game.text());
  const sounds = await game.sounds();
  game.expect('the warp is heard', sounds.includes('warpStart') && sounds.includes('warpEnd'), sounds);
  const spoken = sounds.slice(sounds.indexOf('entering_sector'));
  game.expect('the voice names the same sector as the HUD: gamma one two', spoken.slice(0, 4).join(' ') === 'entering_sector gamma one two', spoken);
  state = await game.wait(1);
  game.expect('a second later the enemies are there', state.enemies.length === 1, state.enemies);
  await game.screenshot('arrived');
}
