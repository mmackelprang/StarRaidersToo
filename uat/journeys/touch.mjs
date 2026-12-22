/** iOS has buttons for everything. A tablet has no keys */
export const name = 'touch';
export const context = { hasTouch: true, isMobile: true, viewport: { width: 1024, height: 768 } };

export async function run(game) {
  await game.start();
  await game.screenshot('tablet');
  for (const [what, button] of [
    ['fire', /fire/i], ['shields', /shield/i], ['the aft view', /aft|view/i], ['the galactic map', /map/i], ['the speed', /speed|\+/i],
  ]) {
    game.expect(`there is a button for ${what}`, await game.page.getByRole('button', { name: button }).count() > 0, 'none');
  }
}
