/** iOS: checkForGameEnd(), justWin(), endGame(). With no enemies left the best rank is lowered by one below Commander */
import { SCOUT } from '../driver.mjs';

export const name = 'victory';

export async function run(game) {
  await game.start({ difficulty: 'Commander', galaxy: { 0: 'starbase', 65: [SCOUT] } });
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  await game.press('Space');
  const state = await game.until(s => !s.playing || s.gameOver, 60);
  game.expect('destroying the last enemy ends the game', state, await game.state());
  game.expect('a victory does not sound like a death', !(await game.sounds()).includes('death'), 'the death explosion plays');
  const flash = await game.colour();
  game.expect('the screen flashes white', Math.min(...flash) > 50, flash);
  await game.wait(1.9);
  const early = await game.shows('RETURN TO BASE');
  await game.wait(0.2);
  game.expect('and the result covers the game 2 seconds after the end', !early && await game.shows('RETURN TO BASE'), { early });
  await game.wait(12);
  const text = (await game.text()).replace(/\s+/g, ' ');
  game.expect('as a victory', text.includes('Victory is ours. The Humons have been vanquished'), text);
  game.expect('with the best rank, which is not posthumous', text.includes('Rank: ZYLON HERO') && !text.includes('Posthumous'), text);
  await game.screenshot('victory');
}
