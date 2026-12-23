export const name = 'help';

export async function run(game) {
  await game.start();
  await game.press('h');
  const text = await game.text();
  await game.screenshot('help');
  const keys = ['SPACE', '0-9', 'F  ', 'V  ', 'G  ', 'T  ', 'P  ', 'H  ', 'F10', 'ENTER'];
  game.expect('H lists the keys', text.includes('CONTROLS') && keys.every(k => text.includes(k)), text);
  game.expect('W is the stick pushed forward: the nose goes down', /W \/ \u2191 +Nose Down/.test(text) && /S \/ \u2193 +Nose Up/.test(text), text);
  await game.press('h');
  game.expect('H closes it', !await game.shows('CONTROLS'), await game.text());

  await game.resize({ width: 1280, height: 720 });
  await game.press('g');
  await game.useFlatMap();
  await game.press('h');
  const sector = game.page.locator('.classic-map > div').nth(72);
  const [box, cell] = [await game.page.locator('.help-overlay').boundingBox(), await sector.boundingBox()];
  const isCovered = cell.x > box.x && cell.x + cell.width < box.x + box.width && cell.y > box.y && cell.y + cell.height < box.y + box.height;
  await game.page.mouse.click(cell.x + cell.width / 2, cell.y + cell.height / 2);
  const state = await game.step(1);
  game.expect('over the map it lets clicks through to the sectors, where it does not have to scroll', isCovered && state.target === 72, [isCovered, state.target]);
}
