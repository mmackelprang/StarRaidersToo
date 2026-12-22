/** iOS: PrologueViewController.swift */
export const name = 'prologue';

export async function run(game) {
  await game.open();
  await game.click('START GAME');
  let state = await game.wait(2.1);
  game.expect('the first game starts with the prologue', state.screen === 'prologue', state.screen);
  game.expect('the story has its music', await game.hears('zylonHope'), 'no zylonHope');
  await game.wait(2);
  game.expect('the story is typed out', await game.shows('Forty centons ago'), await game.text());
  const sounds = await game.sounds();
  game.expect('typing makes its sound', sounds.some(s => s.startsWith('wopr')), sounds);
  await game.wait(1);
  await game.screenshot('story');
  await game.click('SKIP');
  state = await game.enterGame();
  game.expect('skipping it starts the game', state.screen === 'game' && state.playing, state.screen);
}
