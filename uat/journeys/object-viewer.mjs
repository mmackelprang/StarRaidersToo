/** The F10 viewer, which iOS does not have */
export const name = 'object-viewer';

export async function run(game) {
  await game.start();
  const before = await game.press('F10');
  game.expect('F10 opens it and stops the game', before.paused && await game.shows('OBJECT VIEWER'), before.paused);
  const seen = [];
  const drawn = [];
  const middle = { x: 420, y: 200, width: 120, height: 140 };
  for (let i = 0; i < 5; i++) {
    seen.push((await game.text()).match(/(.+) \(\d\/5\)/)?.[1].trim());
    await game.step(60);
    drawn.push(new Set(await game.colours(middle)).size > 20); // More than the crosshairs and empty space
    await game.screenshot(`object-${i + 1}`);
    await game.press('n');
  }
  game.expect('N shows each of the 5 objects', new Set(seen).size === 5, seen);
  game.expect('and draws each of them', drawn.every(Boolean), drawn);
  let state = await game.press('Escape');
  game.expect('Escape goes back to the game', !state.paused && !await game.shows('OBJECT VIEWER'), state.paused);
  await game.press('F10');
  state = await game.press('F10');
  game.expect('F10 goes back too', !state.paused && !await game.shows('OBJECT VIEWER'), state.paused);
}
