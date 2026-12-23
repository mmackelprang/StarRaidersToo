/** iOS runs at 60 frames a second. A 120 Hz display must not double the speed of the game */
export const name = 'refresh-rate';

export async function run(game) {
  await game.start();
  const flight = async () => {
    await game.press('Space');
    const from = (await game.state()).torpedoes[0].position[2];
    const to = (await game.wait(0.5)).torpedoes[0].position[2];
    await game.wait(3);
    return Math.abs(to - from);
  };
  const at60 = await flight();
  await game.page.evaluate(() => { window.requestAnimationFrame = f => setTimeout(() => f(performance.now()), 8); });
  await game.step(2);
  const at120 = await flight();
  game.expect('a torpedo flies as far in half a second at 120 Hz as at 60', Math.abs(at120 / at60 - 1) < 0.15, { at60, at120 });
}
