/** A player on a slow or broken connection. The game loads about 15 MB of sound first */
export const name = 'loading';

export async function run(game) {
  let release;
  const held = new Promise(go => { release = go; });
  await game.page.route('**/audio/dreadnaught.mp3', async route => { await held; await route.continue(); });
  await game.page.route('**/audio/beep.mp3', route => route.fulfill({ status: 404, body: '' }));
  await game.open({ settings: { prologueEnabled: false, invertedAxis: false, difficulty: 'Cadet' } });
  await game.click('START GAME');
  await game.wait(3);
  game.expect('while sounds load, the screen says so', /load/i.test(await game.text()), await game.text() || 'an empty screen');
  release();
  const state = await game.enterGame();
  game.expect('a missing sound file does not stop the game', state.playing, state);
  // The browser reports the 404 that this journey itself caused
  game.pageErrors.splice(0, game.pageErrors.length, ...game.pageErrors.filter(e => !e.includes('404')));
}
