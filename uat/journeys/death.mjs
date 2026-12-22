/** iOS: zylonShipHitBy() without shields, boomAndLose(), endGame() */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'death';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  const firstGame = await game.windowListeners();
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  await game.sounds();
  await game.orderEnemyToFire(0);
  let state = await game.until(s => !s.playing || s.gameOver, 100);
  game.expect('a hit without shields ends the game', state, await game.state());
  game.expect('with a last explosion', (await game.sounds()).includes('death'), 'no death sound');
  await game.wait(2);
  await game.wait(9);
  const text = (await game.text()).replace(/\s+/g, ' ');
  game.expect('the cause is told', text.includes('Prototype defense ship destroyed by Humon Fire'), text);
  game.expect('and a rank is given', /Posthumous Rank: [A-Z]{4}/.test(text), text);
  await game.screenshot('game-over');

  await game.click('RETURN TO BASE');
  state = await game.wait(4.1);
  game.expect('the button leads back to the menu', state.screen === 'mainMenu' && await game.shows('START GAME'), state.screen);

  await game.click('START GAME');
  state = await game.enterGame();
  game.expect('the next game starts fresh', state.energy > 9990 && state.shieldStrength === 100 && state.sector === 64, state.energy);
  const secondGame = await game.windowListeners();
  game.expect('nothing of the first game still listens to the keys', JSON.stringify(firstGame) === JSON.stringify(secondGame), { firstGame, secondGame });
  state = await game.press('v');
  game.expect('V works in the second game', state.view === 'aftView', state.view);
}
