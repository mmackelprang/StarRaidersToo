/** iOS inverts pitch for its only steering device, the joystick. Here the keys steer too, so they should follow */
export const name = 'invert-axis';

export async function run(game) {
  await game.start({ invertedAxis: true });
  const box = await game.page.locator('#joystick-container').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await game.page.mouse.move(x, y);
  await game.page.mouse.down();
  await game.page.mouse.move(x, y - 60);
  let state = await game.step(10);
  await game.page.mouse.up();
  await game.step(1);
  game.expect('the joystick pitches the other way', state.rotation[0] < -0.02, state.rotation);
  const before = (await game.state()).rotation[0];
  state = await game.hold('w', 10);
  game.expect('the keys pitch the other way too', state.rotation[0] < before, { before, after: state.rotation[0] });
  await game.press('h');
  const help = await game.text();
  game.expect('and the help says so', /W \/ \u2191 +Nose Up/.test(help) && /S \/ \u2193 +Nose Down/.test(help), help);
  await game.press('h');
  await game.gamepad({ axes: [0, -1] });
  const from = state.rotation[0];
  state = await game.step(10);
  game.expect('and so does a gamepad', state.rotation[0] < from, { from, to: state.rotation[0] });
}
