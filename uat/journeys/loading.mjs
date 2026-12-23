/** A player on a slow or broken connection. The game waits for about 3 MB of effects and voices, but not for the music */
export const name = 'loading';

export async function run(game) {
  let release;
  const held = new Promise(go => { release = go; });
  let end;
  const never = new Promise(go => { end = go; });
  const warnings = [];
  game.page.on('console', m => { if (m.type() === 'warning') warnings.push(m.text()); });
  const answerAfter = promise => async route => { await promise; await route.continue().catch(() => {}); };
  await game.page.route('**/audio/death.mp3', answerAfter(held));
  await game.page.route('**/audio/{dreadnaught,zylonHope}.mp3', answerAfter(never));
  await game.page.route('**/audio/beep.mp3', route => route.fulfill({ status: 404, body: '' }));
  await game.open({ settings: { prologueEnabled: false, invertedAxis: false, difficulty: 'Cadet' } });
  await game.click('START GAME');
  let state = await game.wait(3);
  game.expect('while sounds load, the screen says so', /LOADING \d+ \/ 75/.test(await game.text()), await game.text() || 'an empty screen');
  game.expect('and the game waits for them', !state.playing, state);
  await game.screenshot('waiting');
  release();
  state = await game.enterGame();
  game.expect('a missing sound file does not stop the game', state.playing, state);
  game.expect('nor does music that is still on its way', state.playing && !await game.hears('dreadnaught', 100), 'the music came');
  game.expect('then the screen is gone', !await game.shows('LOADING'), await game.text());
  game.expect('the console names the missing file', warnings.some(w => /could not be loaded: beep$/.test(w)), warnings);

  await game.page.unroute('**/audio/death.mp3');
  await game.page.route('**/audio/death.mp3', answerAfter(never));
  await game.reload();
  await game.click('START GAME');
  await game.wait(3);
  await game.page.waitForFunction(() => document.body.innerText.includes('LOADING 74 / 75'), null, { timeout: 20_000 }).catch(() => {});
  // The last of the others came between 1 and 3 seconds after the click, so the 10 seconds end between 11 and 13
  state = await game.wait(7);
  game.expect('for a file that never answers it waits 10 seconds', !state.playing && await game.shows('LOADING 74 / 75'), await game.text());
  await game.wait(4);
  state = await game.enterGame();
  game.expect('and then starts without it', state.playing, state);
  game.expect('which the console says too', warnings.some(w => /could not be loaded: beep, death$/.test(w)), warnings);
  end();
  // The browser reports the 404 that this journey itself caused
  game.pageErrors.splice(0, game.pageErrors.length, ...game.pageErrors.filter(e => !e.includes('404')));
}
