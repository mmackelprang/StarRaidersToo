/** From a game to the player's guide and back with a finger (not on iOS) */
export const name = 'guide-touch';
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

export async function run(game) {
  const { page } = game;
  const overlay = page.locator('.guide-overlay');
  const guide = page.frameLocator('.guide-overlay iframe');
  await game.open();
  await page.locator('.menu-guide').tap();
  await guide.getByText('Quick start').waitFor();
  await page.getByText('BACK TO GAME').tap();
  await overlay.waitFor({ state: 'hidden' });
  game.expect('from the menu and back', (await game.state()).screen === 'mainMenu', (await game.state()).screen);

  await game.start();
  await game.tap(/^PAUSE$/);
  await game.tap(/^HOW TO PLAY$/);
  await overlay.waitFor();
  for (const size of [{ width: 390, height: 844 }, { width: 667, height: 375 }]) {
    await page.setViewportSize(size);
    const back = await page.getByText('BACK TO GAME').boundingBox();
    game.expect(`at ${size.width} x ${size.height} BACK TO GAME is large enough and in view`,
      back.height >= 43.5 && back.x >= 0 && back.x + back.width <= size.width && back.y >= 0, back);
    await game.screenshot(`guide ${size.width} x ${size.height}`);
  }
  for (let i = 0; i <= 8; i++) await game.fingers({ thumb: { x: 300, y: 320 - i * 25 } });
  await game.fingers({});
  await page.waitForTimeout(400);
  const scrolled = await guide.locator('html').evaluate(html => html.scrollTop);
  game.expect('a finger scrolls the guide', scrolled > 80, scrolled);

  await page.getByText('BACK TO GAME').tap();
  await overlay.waitFor({ state: 'hidden' });
  await game.tap(/^RESUME$/);
  const state = await game.wait(1);
  game.expect('and the game goes on', state.playing && !state.paused, state);
}
