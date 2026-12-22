/** iOS: pauseGame(). Here on P, as FUTURE-WORK.md proposes */
export const name = 'pause';

export async function run(game) {
  await game.start();
  const before = await game.press('p');
  const after = await game.wait(3);
  const paused = game.expect('P stops the game', before.paused && after.energy === before.energy, { paused: before.paused, energy: [before.energy, after.energy] });
  const rest = ['the screen says PAUSED', 'keys do nothing meanwhile', 'P goes on',
    'the sound stops and goes on with it', 'the help can be read meanwhile', 'a hidden tab pauses the game',
    'coming back does not go on by itself'];
  if (!paused) return game.cannotCheck(rest, 'P stops the game');
  game.expect(rest[0], await game.shows('PAUSED'), await game.text());
  let state = await game.press('Space');
  game.expect(rest[1], state.torpedoes.length === 0, state.torpedoes);
  const silent = await game.soundIs('suspended');
  await game.screenshot('paused');
  await game.press('h');
  await game.screenshot('help');
  state = await game.state();
  game.expect(rest[4], state.paused && await game.shows('CONTROLS') && await game.shows('PAUSED'), await game.text());
  await game.press('h');
  await game.press('p');
  state = await game.wait(2);
  game.expect(rest[2], !state.paused && state.energy < before.energy && !await game.shows('PAUSED'), state.energy);
  game.expect(rest[3], silent && await game.soundIs('running'), { silent });

  /** Only the browser can hide a tab, so this says that it did */
  const hide = hidden => game.page.evaluate(h => {
    Object.defineProperty(document, 'hidden', { value: h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await hide(true);
  state = await game.step(1);
  game.expect(rest[5], state.paused, state.paused);
  await hide(false);
  const back = await game.wait(2);
  game.expect(rest[6], back.paused && back.energy === state.energy && await game.shows('PAUSED'), back.paused);

  await game.press('g'); // Refused
  await game.press('p');
  await game.press('g');
  await game.press('p');
  await game.screenshot('map');
}
