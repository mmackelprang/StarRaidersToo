export const name = 'help';

export async function run(game) {
  await game.start();
  await game.press('h');
  const text = await game.text();
  await game.screenshot('help');
  const keys = ['SPACE', '0-9', 'F  ', 'V  ', 'G  ', 'T  ', 'P  ', 'H  ', 'F10', 'ENTER'];
  game.expect('H lists the keys', text.includes('CONTROLS') && keys.every(k => text.includes(k)), text);
  await game.press('h');
  game.expect('H closes it', !await game.shows('CONTROLS'), await game.text());
}
