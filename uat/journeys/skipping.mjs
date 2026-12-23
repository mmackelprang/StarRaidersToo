/** Enter or a click goes on to the next screen: from the prologue, from the wait after the end, and from the result */
import { QUIET_GALAXY } from '../driver.mjs';

export const name = 'skipping';
export const slow = 25;

/** Without enemies the game is won at once */
const WON = { 0: 'starbase' };

export async function run(game) {
  const { page } = game;
  const { keyboard, mouse } = page;
  const click = async () => {
    await mouse.click(480, 200);
    return game.state();
  };
  /** Only the result has it, and it is there before the button is shown */
  const isComplete = async () => /Posthumous Rank: \S/.test(await game.text());
  const isTyping = async () => /Zylon Command/.test(await game.text()) && !/Posthumous/.test(await game.text());
  /** End the game that runs now, and look a moment after the end */
  const end = async (how, seconds) => {
    if (how === 'defeat') await game.setShip({ energyStore: 0 });
    else await game.setGalaxy(WON);
    if (!await game.until(s => s.gameOver, 10)) throw new Error('The game did not end');
    return game.wait(seconds);
  };
  /** The game is over, and the result is not there yet */
  const waits = async () => (await game.state()).screen === 'game' && !await game.shows('RETURN TO BASE');

  // The prologue
  await game.open();
  await page.getByRole('button', { name: 'START GAME' }).focus();
  for (let i = 0; i < 6; i++) {
    await keyboard.down('Enter'); // Held: from the second one on they are repeats
    await game.wait(0.4);
  }
  let state = await game.wait(1);
  game.expect('Enter held on START GAME does not skip the prologue too', state.screen === 'prologue' && await game.shows('Forty'), state.screen);
  await keyboard.up('Enter');
  await keyboard.press('Enter');
  state = await game.wait(1.1);
  game.expect('Enter skips the prologue', state.screen === 'game', state.screen);

  // Victory. Its models come only after it
  await game.enterGame();
  await end('victory', 0.4);
  await keyboard.press('Enter');
  await game.wait(0.05);
  game.expect('right after a victory Enter does nothing yet', await waits(), await game.text());
  await game.wait(0.1);
  await keyboard.press('Enter');
  game.expect('half a second later it leads to the result', await game.shows('RETURN TO BASE'), await game.text());
  const flash = () => page.locator('.final-flash').evaluate(light => light.style.opacity);
  const lights = [];
  for (let i = 0; i < 9; i++) {
    lights.push(await flash());
    await game.wait(0.1);
  }
  game.expect('and ends the flashes', lights.every(opacity => opacity === '0'), lights);
  state = await game.wait(1);
  game.expect('and is not more than one step', state.screen === 'gameOver' && await isTyping(), state.screen);
  await game.sounds();
  await keyboard.press('Enter');
  state = await game.wait(0.1);
  game.expect('Enter shows all of the result at once', state.screen === 'gameOver' && await isComplete(), await game.text());
  await keyboard.press('Enter'); // A press too many
  state = await game.wait(2.1);
  game.expect('and one press too many does not leave it before anybody can read it', state.screen === 'gameOver' && await isComplete(), state.screen);
  await keyboard.press('Enter');
  state = await game.wait(2.1);
  game.expect('Enter then leaves it for the menu', state.screen === 'mainMenu' && await game.shows('START GAME'), state.screen);
  await keyboard.press('Enter');
  state = await game.wait(2.1);
  game.expect('and in the menu it does nothing', state.screen === 'mainMenu', state.screen);

  // The same with a mouse, and with the models of the ships on their way when the game is left
  await page.getByRole('button', { name: 'START GAME' }).dblclick();
  state = await game.wait(1.05);
  const isPrologue = state.screen === 'prologue';
  await click(); // The new screen still fades in
  state = await game.wait(1.1);
  game.expect('a double click on START GAME opens the prologue, and a click skips it from the first moment on', isPrologue && state.screen === 'game', { isPrologue, screen: state.screen });
  await game.enterGame();
  let send;
  const held = new Promise(go => { send = go; });
  await page.route('**/models/*.glb', async route => { await held; await route.continue().catch(() => {}); });
  // Clicks as fast as somebody fires, before the end and through it, until the result is there
  await game.setShip({ energyStore: 0 });
  state = await game.state();
  for (let i = 0; i < 40 && state.screen !== 'gameOver'; i++) {
    await click();
    state = await game.wait(0.1);
  }
  await click();
  await game.wait(0.3);
  await click();
  send();
  state = await game.wait(4);
  game.expect('hammering clicks through the end of a game still shows the result', state.screen === 'gameOver' && await game.shows('Zylon Command'), state.screen);
  game.expect('which says how to go on', await game.shows('ENTER OR CLICK TO CONTINUE'), await game.text());
  await game.screenshot('hint');
  await click();
  state = await game.wait(2.1);
  game.expect('and a click leaves it for the menu', state.screen === 'mainMenu', state.screen);

  // Buttons
  await game.wait(2); // The menu fades in
  await game.click('PROLOGUE ON');
  await game.click('START GAME');
  await game.enterGame({ ...QUIET_GALAXY });
  await game.press('p');
  await game.setShip({ energyStore: 0 });
  await game.click('RESUME');
  state = await game.until(s => s.gameOver, 10);
  await game.wait(1.5);
  game.expect('a click on RESUME right before the end does not skip anything', state && await waits(), state);
  await game.wait(1.6);
  await game.wait(7);
  await page.getByRole('button', { name: 'RETURN TO BASE' }).focus();
  await keyboard.press('Enter');
  await game.wait(2.1);
  state = await game.wait(4.2);
  game.expect('Enter on RETURN TO BASE leads to the menu, and stays there', state.screen === 'mainMenu', state.screen);

  await game.click('START GAME');
  await game.enterGame({ ...QUIET_GALAXY });
  await game.press('g');
  const cell = page.locator('.galactic-map-view');
  await cell.hover();
  await mouse.down();
  await end('defeat', 0.2);
  await mouse.up();
  await click();
  await game.wait(1);
  game.expect('a player who was using the map at the end skips nothing by it', await waits(), await game.text());
  await click();
  game.expect('but with the next click', await game.shows('RETURN TO BASE'), await game.text());
}
