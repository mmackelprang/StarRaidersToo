/** A tap goes on to the next screen, but not a finger that scrolls or that still plays */
import { QUIET_GALAXY, SCOUT } from '../driver.mjs';

export const name = 'skipping-touch';
export const slow = 30;
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

export async function run(game) {
  const screen = async () => (await game.state()).screen;
  const swipe = async (from, to) => {
    for (let i = 0; i <= 8; i++) await game.fingers({ thumb: { x: 300, y: from + ((to - from) * i) / 8 } });
    await game.fingers({});
    await game.page.waitForTimeout(300);
  };
  const middle = game.page.locator('body');

  await game.open();
  await game.tap(/^START GAME$/);
  await game.wait(31); // Until the text is higher than its window
  const position = () => game.page.evaluate(() => [...document.querySelectorAll('.telemetry-text')].map(e => e.parentElement.scrollTop).join());
  const before = await position();
  await swipe(80, 250);
  await swipe(250, 200);
  const after = await position();
  await game.wait(1.1);
  game.expect('a finger that scrolls the story does not skip it', before !== after && await screen() === 'prologue', { before, after, screen: await screen() });
  await game.tap(middle);
  await game.wait(1.1);
  game.expect('a tap does', await screen() === 'game', await screen());

  // Victory, by a finger that goes on firing
  await game.enterGame({ 0: 'starbase', 65: [SCOUT] });
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  const fire = await game.middleOf(game.page.getByRole('button', { name: /^fire/i }));
  let state = await game.state();
  for (let i = 0; i < 40 && !state.gameOver; i++) {
    await game.fingers({ finger: fire });
    state = await game.fingers({});
  }
  if (!state.gameOver) throw new Error('The last enemy was not hit');
  for (let i = 0; i < 5; i++) { // Less than half a second
    await game.fingers({ finger: fire });
    await game.fingers({});
    await game.page.waitForTimeout(50);
    await game.step(2);
  }
  await game.wait(0.3);
  game.expect('a finger that goes on firing after the end skips nothing', await screen() === 'game' && !await game.shows('RETURN TO BASE'), await game.text());
  await game.tap(middle);
  game.expect('the next tap leads to the result', await game.shows('RETURN TO BASE'), await game.text());
  await game.wait(1.9);
  await game.tap(middle);
  await game.wait(0.8);
  game.expect('which says how to go on, and a tap shows all of it at once', await screen() === 'gameOver' && await game.shows('TAP TO CONTINUE') && /Posthumous Rank: \S/.test(await game.text()), await game.text());
  await game.tap(middle);
  await game.wait(2.1);
  game.expect('a tap on it leads to the menu', await screen() === 'mainMenu', await screen());

  // Defeat, with the finger on the joystick
  await game.wait(2);
  await game.tap(/^PROLOGUE ON$/);
  await game.tap(/^START GAME$/);
  await game.enterGame(QUIET_GALAXY);
  await game.fingers({ thumb: await game.middleOf(game.page.locator('#joystick-container')) });
  await game.setShip({ energyStore: 0 });
  if (!await game.until(s => s.gameOver, 10)) throw new Error('The game did not end');
  await game.wait(1);
  await game.fingers({});
  await game.wait(0.2);
  game.expect('to let go of the joystick after the end skips nothing', !await game.shows('RETURN TO BASE'), await game.text());
  await game.tap(middle);
  await game.wait(2.7);
  await game.tap(middle);
  await game.wait(0.7);
  await game.tap(middle);
  await game.wait(2.1);
  game.expect('three taps lead from a defeat to the menu', await screen() === 'mainMenu', await screen());
}
