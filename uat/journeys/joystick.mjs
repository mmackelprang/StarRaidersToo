/** iOS: JoyStickView.swift. 0 degrees is up, thrust is displacement / 100 */
export const name = 'joystick';

export async function run(game) {
  await game.start();
  const box = await game.page.locator('#joystick-container').boundingBox();
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await game.page.mouse.move(x, y);
  await game.page.mouse.down();
  await game.page.mouse.move(x + 60, y);
  let state = await game.step(10);
  game.expect('dragging the stick sideways turns the ship', Math.abs(state.rotation[1]) > 0.02 && Math.abs(state.rotation[0]) < 0.001, state.rotation);
  await game.page.mouse.up();
  const released = await game.step(1);
  state = await game.step(10);
  game.expect('letting go stops the turn', state.rotation.join() === released.rotation.join(), state.rotation);
}
