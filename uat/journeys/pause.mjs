/** iOS: pauseGame(). Here on P, as FUTURE-WORK.md proposes */
export const name = 'pause';

export async function run(game) {
  await game.start();
  const before = await game.press('p');
  const after = await game.wait(3);
  const paused = game.expect('P stops the game', before.paused && after.energy === before.energy, { paused: before.paused, energy: [before.energy, after.energy] });
  const rest = ['the screen says PAUSED', 'keys do nothing meanwhile', 'P goes on'];
  if (!paused) return game.cannotCheck(rest, 'P stops the game');
  game.expect(rest[0], await game.shows('PAUSED'), await game.text());
  let state = await game.press('Space');
  game.expect(rest[1], state.torpedoes.length === 0, state.torpedoes);
  await game.press('p');
  state = await game.wait(2);
  game.expect(rest[2], !state.paused && state.energy < before.energy, state.energy);
}
