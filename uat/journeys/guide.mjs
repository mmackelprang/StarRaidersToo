/** The player's guide next to the game (not on iOS) */
export const name = 'guide';

export async function run(game) {
  const { page } = game;
  await game.open();
  await page.goto(new URL('guide.html', page.url()).href);
  await page.waitForFunction(() => document.querySelectorAll('.ranks li').length > 0);
  const kbds = scope => page.locator(`${scope} kbd`).allTextContents();
  const text = await page.locator('body').innerText();
  await game.screenshot('guide');

  const headings = await page.locator('h2').allTextContents();
  game.expect('the guide is a page of its own, and begins with the quick start', headings[0] === 'Quick start', headings);
  const quick = await kbds('.quick');
  game.expect('the quick start names the keys and the buttons for touch',
    quick.length > 0 && ['F', 'SHIELDS', 'G', 'MAP', 'SPACE', 'FIRE'].every(k => quick.includes(k)), quick);
  const lists = {};
  for (const list of ['keys', 'map-keys', 'touch', 'gamepad']) lists[list] = await kbds(`[data-list="${list}"]`);
  game.expect('it lists all controls', lists.keys.length === 16 && lists['map-keys'].length === 5 && lists.touch.length === 9 && lists.gamepad.length === 6, lists);
  game.expect('it does not tell about god mode', !/\bgod\b/i.test(text), 'it does');

  for (const size of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1280, height: 720 }]) {
    await page.setViewportSize(size);
    const found = await page.evaluate(() => ({
      tooWide: document.documentElement.scrollWidth - innerWidth,
      smallest: Math.min(...[...document.querySelectorAll('main *')].map(e => parseFloat(getComputedStyle(e).fontSize))),
      scrolls: document.documentElement.scrollHeight > innerHeight,
    }));
    await game.screenshot(`guide ${size.width} x ${size.height}`);
    game.expect(`at ${size.width} x ${size.height} it is readable, and scrolls only down`, found.tooWide <= 0 && found.smallest >= 14 && found.scrolls, found);
  }

  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 2));
  const play = await page.locator('nav .play').boundingBox();
  game.expect('PLAY stays in view', play.y >= 0 && play.y < 100, play);

  // What the text itself names must be in the game
  const named = await page.locator('kbd').allTextContents();
  await page.locator('nav .play').click();
  await page.waitForURL(url => !url.pathname.endsWith('guide.html'));
  await page.getByText('START GAME').waitFor();
  game.expect('PLAY leads to the menu', await page.locator('.menu-guide').isVisible(), page.url());

  // Over the menu and the game
  const overlay = page.locator('.guide-overlay');
  const inside = page.frameLocator('.guide-overlay iframe');
  const isOpen = async () => await overlay.isVisible();
  const closes = async () => { await overlay.waitFor({ state: 'hidden' }); return true; };
  const scrollTop = () => inside.locator('html').evaluate(html => html.scrollTop);
  await game.start();
  const before = await game.wait(1);
  await page.keyboard.press('F1');
  await inside.locator('.ranks li').first().waitFor(); // Its script is there, and hears the keys
  let state = await game.wait(2);
  game.expect('F1 in flight opens it, and the game waits', await isOpen() && state.paused && state.energy === (await game.state()).energy && !await inside.locator('nav .play').isVisible(), state.paused);
  await game.screenshot('guide over the game');
  const heldF1 = await inside.locator('body').evaluate(body => body.dispatchEvent(new KeyboardEvent('keydown', { code: 'F1', repeat: true, bubbles: true, cancelable: true })));
  game.expect('F1 held too long opens no help of the browser, and leaves the guide open', !heldF1 && await isOpen(), heldF1);
  await page.keyboard.press('Space');
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(500);
  const place = await scrollTop();
  state = await game.state();
  game.expect('the keys scroll the guide and do nothing in the game', place > 200 && state.torpedoes.length === 0, { place });
  await page.keyboard.press('F1');
  await closes();
  state = await game.wait(1);
  game.expect('F1 goes back to the same game, which is still paused', state.playing && state.paused && state.energy <= before.energy && await game.shows('PAUSED'), state);
  await page.getByText('HOW TO PLAY', { exact: true }).filter({ visible: true }).click();
  game.expect('HOW TO PLAY in the pause opens it where it was left', await isOpen() && Math.abs(await scrollTop() - place) < 2, [place, await scrollTop()]);
  await page.getByText('BACK TO GAME').click();
  await closes();
  await game.press('p');
  state = await game.press('Space');
  game.expect('BACK TO GAME goes back, and then the keys belong to the game again', !state.paused && state.torpedoes.length === 1, state.torpedoes);
  for (const [what, leave] of [['Escape', () => page.keyboard.press('Escape')], ['the back button of the browser', () => page.evaluate(() => history.back())]]) {
    await page.keyboard.press('F1');
    await overlay.waitFor();
    await leave();
    await closes();
    state = await game.step(1);
    game.expect(`${what} closes it and leaves the game as it is`, state.playing && state.paused, state.screen);
    await game.press('p');
  }

  await game.press('g');
  const onMap = (await page.locator('.galactic-map-overlay button').allTextContents()).filter(label => label !== 'SHIELDS');
  game.expect('the guide names every button of the map', onMap.length >= 8 && onMap.every(label => named.includes(label)), { onMap, named });
  await page.keyboard.press('F1');
  await overlay.waitFor();
  await page.keyboard.press('F1');
  await closes();
  state = await game.step(1);
  game.expect('over the map it opens too, and the map is still there', state.paused && await game.shows('ENGAGE WARP'), state);

  await game.reload();
  await page.locator('.menu-guide').click();
  await inside.locator('.ranks li').first().waitFor(); // Its script is there, and hears the keys
  game.expect('HOW TO PLAY in the menu opens it over the menu', await isOpen() && !page.url().includes('guide.html'), page.url());
  await page.keyboard.press('F1');
  await closes();
  await page.keyboard.press('F1');
  game.expect('and F1 does too', await isOpen(), 'closed');
}
