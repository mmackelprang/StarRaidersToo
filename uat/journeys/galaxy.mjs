/** iOS: GalaxyMapModel.init(). Most ships a sector holds, and sectors that are drawn, by difficulty */
export const name = 'galaxy';

export async function run(game) {
  for (const [difficulty, sectors, ships] of [['Cadet', 12, 3], ['Zylon Lord', 40, 7]]) {
    if (difficulty === 'Cadet') await game.start({ difficulty, galaxy: null });
    else {
      // A new visit with other settings, on the same stopped clock
      await game.page.evaluate(d => localStorage.setItem('starRaidersToo_settings',
        JSON.stringify({ prologueEnabled: false, invertedAxis: false, difficulty: d })), difficulty);
      await game.page.reload();
      await game.page.waitForFunction(() => window.__uat);
      await game.click('START GAME');
      await game.enterGame(null);
    }
    const { galaxy } = await game.state();
    const bases = galaxy.flatMap((s, i) => (s.type === 'starbase' ? [Math.floor(i / 32)] : []));
    const enemies = galaxy.filter(s => s.type.startsWith('enemy'));
    game.expect(`${difficulty}: one starbase in each quadrant`, bases.join() === '0,1,2,3', bases);
    game.expect(`${difficulty}: up to ${sectors} enemy sectors, a few may coincide`, enemies.length <= sectors && enemies.length > sectors / 2, enemies.length);
    game.expect(`${difficulty}: 1 to ${ships} ships each`, enemies.every(s => s.ships >= 1 && s.ships <= ships && s.ships === s.enemyTypes.length), enemies);
  }
}
