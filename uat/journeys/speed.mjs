/** iOS: a stepper from 0 to 9. The number keys belong to this version */
export const name = 'speed';

export async function run(game) {
  let state = await game.start();
  game.expect('the ship starts at speed 2', state.speed === 2, state.speed);
  await game.sounds();
  const seen = [];
  for (const key of ['0', '5', '9', 'Numpad3']) seen.push((await game.press(key)).speed);
  game.expect('number keys set the speed', seen.join() === '0,5,9,3', seen);
  game.expect('the HUD shows it', await game.shows('SPD:3'), await game.text());
  state = await game.press('Equal');
  const up = state.speed;
  state = await game.press('Minus');
  game.expect('+ and - change it by one', up === 4 && state.speed === 3, [up, state.speed]);
  const sounds = await game.sounds();
  game.expect('changing the speed does not beep', !sounds.includes('beep'), sounds);
  await game.press('9');
  state = await game.press('Equal');
  const most = state.speed;
  await game.press('0');
  state = await game.press('Minus');
  game.expect('it stays between 0 and 9', most === 9 && state.speed === 0, [most, state.speed]);
}
