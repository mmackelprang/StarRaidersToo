export const name = 'prologue-full';

export async function run(game) {
  await game.open();
  await game.click('START GAME');
  await game.wait(40);
  game.expect('the story reaches its end', await game.shows('SAVE THE ZYLON RACE'), await game.text());
  let state = await game.state();
  for (let s = 0; s < 20 && state.screen !== 'game'; s++) state = await game.wait(1);
  game.expect('then the game starts by itself', state.screen === 'game', state.screen);
}
