/** iOS: toggleGalacticMap(), galacticSlide(), alpha() to delta(), DToggle(), gridWarp() */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'galactic-map';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.sounds();
  let state = await game.press('g');
  game.expect('G opens the map', state.view === 'galacticMap' && await game.shows('ENGAGE WARP'), state.view);
  game.expect('the computer says so', (await game.sounds()).includes('galacticMap'), 'no galacticMap');
  await game.screenshot('map');
  const cells = (await game.page.locator('.classic-map > div').allInnerTexts()).map(t => t.trim());
  game.expect('it shows 128 sectors with starbases and enemies in place',
    cells.length === 128 && [0, 40, 90, 127].every(i => cells[i] === '\u2726') && [65, 110].every(i => cells[i] === '\u2666'), cells.join(''));

  const from = state.target;
  const targets = [];
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) targets.push((await game.press(key)).target - from);
  game.expect('arrows move the target by a sector or a row', targets.join() === '1,0,16,0', targets);
  state = await game.chooseSector(100);
  game.expect('a click chooses a sector', state.target === 100 && await game.shows('Target: DELTA 5'), state.target);
  await game.page.locator('input[type=range]').focus();
  state = await game.press('ArrowRight');
  game.expect('an arrow moves the target once after using the slider', state.target === 101, state.target);

  await game.sounds();
  await game.click('ALPHA');
  state = await game.step(1);
  const said = (await game.sounds()).join();
  game.expect('a quadrant button goes to that quadrant, beeps and names it', state.target < 32 && said === 'beep,AlphaSector', [state.target, said]);
  await game.click('ALL');
  game.expect('a button switches to the 3D map', await game.page.getByRole('button', { name: /^[23]D$/ }).count() > 0, 'no 2D/3D button');

  await game.chooseSector(state.sector);
  await game.sounds();
  state = await game.press('Enter');
  game.expect('a warp to the own sector is refused with the failure sound', !state.warping && (await game.sounds()).includes('torpedo_fail'), 'refused in silence');
  state = await game.press('g');
  game.expect('G closes the map', state.view === 'foreView' && !await game.shows('ENGAGE WARP'), state.view);

  await game.press('g');
  const speed = state.speed;
  await game.press('v');
  state = await game.press('5');
  game.expect('view and speed keys do nothing on the map', state.view === 'galacticMap' && state.speed === speed, [state.view, state.speed]);
  state = await game.press('f');
  game.expect('shields do, because the fight goes on', state.shieldsUp, state.shieldsUp);
  await game.press('g');

  await game.page.keyboard.down('d');
  await game.step(3);
  state = await game.press('g');
  const turned = state.rotation;
  await game.page.keyboard.up('d');
  await game.press('g');
  state = await game.step(5);
  game.expect('a key released on the map no longer turns the ship', turned[1] > 0.005 && state.rotation.join() === turned.join(), { turned, now: state.rotation });
}
