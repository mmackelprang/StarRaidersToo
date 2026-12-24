/** iOS: turnShip() and processGameControllerInput(). Left stick steers, A and RT fire, LT shields, B view, LB map. Start pauses, not on iOS */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'gamepad';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  const tap = async button => {
    await game.gamepad({ buttons: [button] });
    await game.step(2);
    await game.gamepad({});
    return game.step(2);
  };
  await game.gamepad({});
  await game.step(1);
  game.expect('connecting one hides the joystick', !await game.page.locator('#joystick-container').isVisible(), 'still visible');
  await game.gamepad({ axes: [1, 0] });
  let state = await game.step(10);
  const [pitch, yaw] = state.rotation;
  game.expect('the stick sideways turns the ship, as the joystick does', yaw > 0.05 && Math.abs(pitch) < 0.01, { pitch, yaw });
  await game.gamepad({ axes: [0, -1] });
  const from = state.rotation;
  state = await game.step(10);
  game.expect('the stick up pitches the ship, as the joystick does', state.rotation[0] > from[0] + 0.05, { from, to: state.rotation });
  await game.gamepad({});
  state = await tap(0);
  game.expect('A fires', state.torpedoes.length === 1, state.torpedoes.length);
  state = await tap(7);
  game.expect('RT fires', state.torpedoes.length === 2, state.torpedoes.length);
  state = await tap(6);
  game.expect('LT raises the shields', state.shieldsUp, state.shieldsUp);
  state = await tap(6);
  game.expect('LT lowers them', !state.shieldsUp, state.shieldsUp);
  state = await tap(1);
  game.expect('B looks behind', state.view === 'aftView', state.view);
  await tap(1);
  state = await tap(4);
  game.expect('LB opens the map', state.view === 'galacticMap', state.view);
  state = await tap(4);
  game.expect('LB closes the map', state.view === 'foreView', state.view);
  state = await tap(9);
  game.expect('Start pauses', state.paused && await game.shows('PAUSED'), state.paused);
  state = await tap(9);
  game.expect('and goes on', !state.paused && !await game.shows('PAUSED'), state.paused);

  // The page of the guide has the keyboard then, but a gamepad still reaches the game
  await game.page.keyboard.press('F1');
  await game.page.locator('.guide-overlay').waitFor();
  state = await tap(9);
  game.expect('Start does not let the game go on behind the guide', state.paused, state.paused);
  await game.page.getByText('BACK TO GAME').click();
  await game.page.locator('.guide-overlay').waitFor({ state: 'hidden' });
  if (!(await game.state()).paused) return;
  state = await tap(9);
  game.expect('and back in the game it does', !state.paused, state.paused);
}
