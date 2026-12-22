export const name = 'resize';

export async function run(game) {
  await game.start();
  await game.page.setViewportSize({ width: 600, height: 800 });
  const state = await game.step(5);
  game.expect('the picture follows the window', state.picture.join() === '600,800', state.picture);
  await game.screenshot('tall');
}
