/** iOS: MainMenuViewController.swift */
export const name = 'menu';

export async function run(game) {
  await game.open();
  await game.screenshot('menu');
  game.expect('the title and the start button are shown', await game.shows('STAR RAIDERS TOO') && await game.shows('START GAME'), await game.text());
  game.expect('a first visit starts as Cadet with the prologue on',
    await game.shows('Difficulty: Cadet') && await game.shows('PROLOGUE ON') && await game.shows('INVERT AXIS OFF'), await game.text());

  game.expect('it is silent until the first click', (await game.sounds()).length === 0 && !await game.hasSoundCard(), 'something plays or wants to');

  const order = [];
  for (let i = 0; i < 5; i++) {
    await game.click('Difficulty:');
    order.push((await game.text()).match(/Difficulty: (.+)/)[1].trim());
  }
  game.expect('the difficulty button goes from easy to hard: Pilot, Commander, Warrior, Zylon Lord, Cadet',
    order.join() === 'Pilot,Commander,Warrior,Zylon Lord,Cadet', order);
  game.expect('menu buttons beep', await game.hears('beep'), 'no beep');
  game.expect('music plays after the first click', await game.hears('dreadnaught'), 'no dreadnaught');
  await game.hideTab(true);
  const silent = await game.soundIs('suspended');
  await game.hideTab(false);
  game.expect('it stops while the tab is hidden and goes on afterwards', silent && await game.soundIs('running'), { silent });

  await game.click('Difficulty:');
  await game.click('PROLOGUE ON');
  await game.click('INVERT AXIS OFF');
  await game.reload();
  game.expect('settings survive a reload',
    await game.shows('Difficulty: Pilot') && await game.shows('PROLOGUE OFF') && await game.shows('INVERT AXIS ON'), await game.text());

  // Phones get larger letters and buttons ('touch-screens'). A desktop window keeps the look it always had
  await game.resize({ width: 1280, height: 720 });
  const look = await game.page.evaluate(() => [...document.querySelectorAll('h1, button')].filter(e => e.checkVisibility())
    .map(e => [parseFloat(getComputedStyle(e).fontSize), Math.round(e.getBoundingClientRect().height)].join(' x ')));
  game.expect('in a desktop window letters and buttons follow its width',
    look.join() === '38.4 x 44,23.04 x 42,15.36 x 27,15.36 x 27,15.36 x 27', look);
}
