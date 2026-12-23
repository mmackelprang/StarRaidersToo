/** iOS: HumonShip.swift, spawnEnemy(), cleanSceneAndUpdateSectorNodeObjects() */
import { SCOUT, FIGHTER, DESTROYER, QUIET_GALAXY } from '../driver.mjs';

export const name = 'enemies';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT, FIGHTER, DESTROYER] } });
  await game.hold('d', 150);
  let state = await game.warpTo(65);
  await game.press('f'); // Or a torpedo may end the game before the last check
  game.expect('all three types appear', state.enemies.map(e => e.type).join() === '0,1,2', state.enemies);
  game.expect('they appear ahead, whichever way the ship turned before',
    state.enemies.every(e => e.position[2] < -50 && Math.abs(e.position[0]) < 15), state.enemies);
  const from = state.enemies.map(e => e.position);
  state = await game.step(200);
  await game.screenshot('three-types');
  game.expect('they fly about', state.enemies.every((e, i) => Math.hypot(...e.position.map((v, a) => v - from[i][a])) > 1), state.enemies);

  // Those that fly their maneuvers, not one that is held. The mean, because each also flies to and fro
  const meanOf = s => s.enemies.reduce((sum, e) => sum + e.position[2], 0) / s.enemies.length;
  await game.press('9');
  const far = meanOf(await game.state());
  state = await game.step(60);
  game.expect('flying at full speed gains on enemies that fly their maneuvers', far > -35 || meanOf(state) > far + 5, [far, meanOf(state)]);
  await game.press('0');

  await game.holdEnemy(0, [0, 0, -80]);
  await game.press('9');
  const start = (await game.state()).enemies[0].position[2];
  state = await game.step(10);
  game.expect('flying fast brings the ship closer to them', state.enemies[0].position[2] > start + 5, [start, state.enemies[0].position[2]]);

  // For whoever looks at the pictures: noses, not engines, point at the player
  await game.press('0');
  await game.holdEnemy(0, [-9, 4, -25]);
  await game.holdEnemy(1, [9, 5, -25]);
  await game.holdEnemy(2, [0, -5, -25]);
  await game.step(2);
  await game.screenshot('facing-the-player');
}
