/** Not on iOS: a raid that nobody stops takes a starbase, but not in god mode, and the last one ends the game */
import { SCOUT } from '../driver.mjs';

export const name = 'raid-lost';
export const slow = 75;

/** As Lord: 16 seconds until a fleet attacks that is next to the starbase already, and 55 until the starbase falls */
const GALAXY = { 70: 'starbase', 71: [SCOUT], 127: 'starbase', 110: [SCOUT] };
const LOST = 'gammaStationDestroyed';

/** Play until so many seconds are left */
async function waitUntil(game, seconds) {
  return game.wait((await game.state()).raids[0].secondsLeft - seconds);
}

async function attack(game) {
  await game.beginRaid(71, 70);
  await game.wait(16.1);
  if (!(await game.raidLine()).includes('UNDER ATTACK')) throw new Error('The attack did not begin');
  await game.sounds();
}

export async function run(game) {
  const colour = () => game.page.locator('.raid-line').evaluate(line => getComputedStyle(line).color);
  await game.start({ difficulty: 'Zylon Lord', galaxy: GALAXY });

  await attack(game);
  await waitUntil(game, 16.5);
  const calm = [await colour(), await game.raidLine()];
  await waitUntil(game, 14.5);
  const urgent = [await colour(), await game.raidLine()];
  game.expect('in the last 15 seconds the line is red and has a sign as well',
    calm[0] !== urgent[0] && urgent[0] === 'rgb(255, 51, 51)' && calm[1].endsWith('8 0:17') && urgent[1].endsWith('8 ! 0:15'), { calm, urgent });
  await game.screenshot('urgent');
  let state = await waitUntil(game, 0.5);
  game.expect('until the end the starbase stands, and nothing sounds', state.galaxy[70].type === 'starbase' && (await game.sounds()).length === 0, state.galaxy[70]);
  state = await game.wait(1);
  game.expect('then it is gone, the fleet stays where it is, and the game goes on',
    state.galaxy[70].type === 'empty' && state.galaxy[71].ships === 1 && state.raids.length === 0 && !state.gameOver, [state.galaxy[70], state.galaxy[71]]);
  game.expect('the line says so', await game.raidLine() === 'STARBASE GAMMA 7 DESTROYED', await game.raidLine());
  await game.screenshot('destroyed');
  await game.wait(4);
  const sounds = await game.sounds();
  game.expect('and the voice, which blames nobody', sounds.join() === LOST && await game.raidLine() === '', sounds);

  const type = async () => { for (const letter of 'zylon') await game.press(letter); };
  await game.setGalaxy(GALAXY);
  await type();
  await attack(game);
  await waitUntil(game, 0.5);
  state = await game.wait(1);
  game.expect('in god mode the starbase stands after the countdown, and the line calls it safe',
    state.godMode && state.galaxy[70].type === 'starbase' && state.raids.length === 0 && await game.raidLine() === 'STARBASE GAMMA 7 IS SAFE', [state.galaxy[70], await game.raidLine()]);
  await game.wait(4);
  game.expect('and the voice says nothing', !(await game.sounds()).includes(LOST), LOST);
  await type();

  const { 127: _, ...oneStarbase } = GALAXY;
  await game.setGalaxy(oneStarbase);
  await attack(game);
  await waitUntil(game, 0.5);
  state = await game.wait(1);
  game.expect('the last starbase falls while the player is elsewhere: the game is over, without a line', state.gameOver && await game.raidLine() === '', [state.gameOver, await game.raidLine()]);
  await game.wait(12);
  const text = (await game.text()).replace(/\s+/g, ' ');
  game.expect('and the result names the cause', text.includes('All is lost. Zylon outposts destroyed'), text);
  game.expect('but the voice does not talk over the ending', !(await game.sounds()).includes(LOST), LOST);
  await game.screenshot('result');
}
