/** iOS has buttons for everything. A phone has no keys: this whole journey is played with fingers */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'touch';
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.screenshot('flight');
  const button = label => game.page.getByRole('button', { name: label });
  const isShown = label => button(label).first().isVisible();
  const missing = [];
  for (const [what, label] of [
    ['fire', /fire/i], ['shields', /shield/i], ['the aft view', /aft|view/i], ['the galactic map', /map/i], ['the speed', /speed|\+/i],
    ['the tactical display', /^tac/i], ['a pause', /^pause$/i],
  ]) {
    if (!game.expect(`there is a button for ${what}`, await button(label).count() > 0, 'none')) missing.push(what);
  }
  if (missing.length) return game.cannotCheck(['playing by touch'], `there is a button for ${missing[0]}`);

  await game.sounds();
  let state = await game.tap(/^fire/i);
  await game.step(3);
  state = await game.step(1);
  let sounds = await game.sounds();
  game.expect('a tap on FIRE fires one torpedo, and sounds once', state.torpedoes.length === 1 && sounds.join() === 'photon_sound', [state.torpedoes.length, sounds]);
  const still = state.rotation.join();
  state = await game.tap(/^shields/i);
  state = await game.step(5);
  game.expect('a tap on SHIELDS raises them, once', state.shieldsUp && (await game.sounds()).join() === 'shieldsUp', state.shieldsUp);
  const { speed } = state;
  state = await game.tap(/^speed \+/i);
  game.expect('SPEED + makes the ship faster by one', state.speed === speed + 1, [speed, state.speed]);
  state = await game.tap(/^speed \u2212/i);
  game.expect('SPEED \u2212 makes it slower by one', state.speed === speed, [speed, state.speed]);
  state = await game.tap(/^view/i);
  game.expect('VIEW looks behind', state.view === 'aftView', state.view);
  await game.tap(/^view/i);
  await game.tap(/^tac/i);
  game.expect('TAC shows the tactical display', await game.shows('Enemies In Sector'), await game.text());
  await game.tap(/^tac/i);
  state = await game.step(1);
  const { scrolled, zoom, selected } = await game.page.evaluate(() => ({
    scrolled: window.scrollX + window.scrollY, zoom: window.visualViewport.scale, selected: String(getSelection()),
  }));
  game.expect('taps on buttons do not steer, scroll, zoom or select', state.rotation.join() === still && scrolled === 0 && zoom === 1 && selected === '',
    { rotation: state.rotation, scrolled, zoom, selected });

  const stick = await game.middleOf(game.page.locator('#joystick-container'));
  const right = { x: stick.x + 60, y: stick.y };
  const fire = await game.middleOf(button(/^fire/i));
  const turnOf = (from, to) => Math.abs(to.rotation[1] - from.rotation[1]);
  const isStill = async () => {
    const from = await game.step(1);
    const to = await game.step(10);
    return from.rotation.join() === to.rotation.join();
  };

  await game.until(s => s.torpedoes.length === 0, 200, 10);
  await game.fingers({ left: stick });
  let from = await game.fingers({ left: right });
  state = await game.fingers({ left: right, right: fire });
  const fired = state.torpedoes.length;
  state = await game.step(20);
  game.expect('one finger steers while another fires', turnOf(from, state) > 0.04 && fired === 1, { from: from.rotation, to: state.rotation, fired });
  game.expect('holding FIRE fires no more than one torpedo', state.torpedoes.length === 1, state.torpedoes.length);
  from = state;
  await game.fingers({ left: right });
  state = await game.step(10);
  game.expect('and goes on steering when the other is lifted', turnOf(from, state) > 0.02, [from.rotation, state.rotation]);
  await game.fingers({});
  game.expect('lifting the finger ends the turn', await isStill(), 'still turning');

  await game.fingers({ left: stick });
  await game.fingers({ left: right });
  await game.fingers({ left: right, second: { x: stick.x - 50, y: stick.y } });
  from = await game.step(1);
  state = await game.step(10);
  game.expect('a second finger on the joystick changes nothing', state.rotation[1] - from.rotation[1] > 0.02, [from.rotation, state.rotation]);
  await game.fingers({ second: { x: stick.x - 50, y: stick.y } });
  game.expect('and when the first is lifted the ship flies straight', await isStill(), 'still turning');
  await game.fingers({});

  await game.fingers({ left: stick });
  await game.fingers({ left: right });
  await game.cancelTouch();
  game.expect('a touch that the system takes away ends the turn', await isStill(), 'still turning');

  await game.fingers({ left: stick });
  await game.fingers({ left: right });
  await game.hideTab(true);
  await game.hideTab(false);
  state = await game.step(1);
  game.expect('a hidden tab pauses, and RESUME is there', state.paused && await isShown(/^resume$/i), state.paused);
  await game.screenshot('paused');
  state = await game.tap(/^resume$/i);
  game.expect('RESUME goes on', !state.paused && await isShown(/^pause$/i) && !await game.shows('PAUSED'), state.paused);
  game.expect('and the finger that was on the joystick turns nothing any more', await isStill(), 'still turning');
  await game.fingers({});

  await game.fingers({ right: fire });
  await game.fingers({ right: fire, left: stick });
  from = await game.fingers({ right: fire, left: right });
  state = await game.step(10);
  game.expect('a finger that comes to the joystick while FIRE is held steers', turnOf(from, state) > 0.02, [from.rotation, state.rotation]);
  await game.fingers({ left: right });
  from = await game.fingers({ left: right, right: fire });
  state = await game.step(10);
  game.expect('and goes on when FIRE is lifted and touched again', turnOf(from, state) > 0.02, [from.rotation, state.rotation]);
  await game.fingers({});

  await game.fingers({ left: stick });
  await game.fingers({ left: right });
  await game.gamepad({});
  await game.step(1);
  const padStopsIt = await isStill();
  await game.unplugGamepad();
  await game.step(1);
  game.expect('a gamepad that connects ends the turn of a finger, also after it is gone', padStopsIt && await isStill(), { padStopsIt });
  await game.fingers({});

  const { width, height } = game.page.viewportSize();
  await game.fingers({ left: stick });
  await game.fingers({ left: right });
  await game.resize({ width: height, height: width });
  await game.fingers({});
  game.expect('the phone is turned with a finger on the joystick: when it is lifted the ship flies straight', await isStill(), 'still turning');
  const middle = await game.middleOf(game.page.locator('#joystick-container'));
  await game.fingers({ left: middle });
  from = await game.fingers({ left: { x: middle.x + 60, y: middle.y } });
  state = await game.step(10);
  game.expect('and the joystick steers where it is now', turnOf(from, state) > 0.02, [from.rotation, state.rotation]);
  await game.fingers({});
  await game.resize({ width, height });

  // Off the button and on it again, as an unsure finger does
  await game.until(s => s.torpedoes.length === 0, 200, 10);
  await game.fingers({ right: fire });
  await game.fingers({ right: { x: fire.x - 200, y: fire.y - 100 } });
  await game.fingers({ right: fire });
  await game.fingers({});
  state = await game.step(2);
  game.expect('a finger that slides off FIRE and back fires once', state.torpedoes.length === 1, state.torpedoes.length);
  await game.page.keyboard.press('Space');
  state = await game.step(2);
  game.expect('the space bar still fires once after a tap on FIRE', state.torpedoes.length === 2, state.torpedoes.length);
  if (state.shieldsUp) await game.tap(/^shields/i);

  // A whole fight
  await game.sounds();
  state = await game.tap(/^map/i);
  game.expect('MAP opens the map, without choosing a sector or closing it by the same tap',
    state.view === 'galacticMap' && state.target === from.target && (await game.sounds()).sort().join() === 'beep,galacticMap', [state.view, state.target]);
  game.expect('and hides joystick and flight buttons', !await isShown(/^fire/i) && !await game.page.locator('#joystick-container').isVisible(), 'still there');
  await game.tap(/^2D$/);
  state = await game.tap(game.page.locator('.classic-map > div').nth(65));
  game.expect('a tap chooses a sector', state.target === 65, state.target);
  await game.screenshot('map');
  await game.tap(/^3D$/);
  await game.screenshot('map-3d');
  await game.tap(/^2D$/);
  await game.tap(/^pause$/i);
  const refused = await game.tap(/^engage warp$/i);
  game.expect('the map pauses and goes on by touch too', refused.paused && !refused.warping && await isShown(/^resume$/i), refused.paused);
  await game.screenshot('map-paused');
  await game.tap(/^resume$/i);
  await game.tap(/^close$/i);
  state = await game.step(1);
  game.expect('CLOSE closes it, and the flight buttons are back', state.view === 'foreView' && await isShown(/^fire/i), state.view);
  await game.tap(/^map/i);
  state = await game.tap(/^engage warp$/i);
  game.expect('ENGAGE WARP starts the warp', state.warping && state.view === 'foreView', [state.warping, state.view]);
  state = await game.wait(7.2);
  game.expect('and it arrives at the sector that was tapped', state.sector === 65 && state.enemies.length === 1, [state.sector, state.enemies.length]);
  await game.holdEnemy(0, [0, 0, -40]);
  state = await game.tap(/^shields/i);
  await game.tap(/^fire/i);
  await game.screenshot('fight');
  const won = await game.until(s => s.enemies.length === 0, 60);
  game.expect('shields up and a shot by touch win the fight', state.shieldsUp && won, state.shieldsUp);

  state = await game.tap(/^pause$/i);
  const later = await game.wait(2);
  game.expect('PAUSE stops the game', state.paused && later.energy === state.energy && await game.shows('PAUSED'), [state.paused, state.energy, later.energy]);
  await game.sounds();
  await game.tap(/^fire/i);
  state = await game.tap(/^shields/i);
  game.expect('the buttons do nothing meanwhile, in silence', state.shieldsUp && state.torpedoes.length === 0 && (await game.sounds()).length === 0, state.torpedoes);
  state = await game.tap(/^resume$/i);
  const { energy } = state;
  state = await game.wait(2);
  game.expect('and RESUME goes on with it', !state.paused && state.energy < energy, [state.paused, energy, state.energy]);

  await game.gamepad({});
  await game.step(1);
  game.expect('a gamepad takes the place of the buttons', !await isShown(/^fire/i) && !await isShown(/^pause$/i), 'still there');
  await game.hideTab(true);
  await game.hideTab(false);
  await game.step(1);
  game.expect('but a pause can still be ended by touch', await isShown(/^resume$/i), 'no RESUME');
  await game.tap(/^resume$/i);
  await game.unplugGamepad();
  await game.step(1);
  game.expect('without it the buttons are back', await isShown(/^fire/i) && await game.page.locator('#joystick-container').isVisible(), 'no FIRE');

  await game.setShip({ energyStore: 0 });
  await game.step(3);
  const controls = [/^fire/i, /^pause$/i, /^resume$/i, /^map/i];
  const left = [];
  for (const label of controls) if (await isShown(label)) left.push(String(label));
  game.expect('at the end the controls are gone', left.length === 0 && !await game.page.locator('#joystick-container').isVisible(), left);
}
