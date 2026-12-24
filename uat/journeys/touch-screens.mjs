/** From the menu to the end screen and back, by touch alone, and every text on the way can be read on a phone */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';
import { look, useScreen } from '../lib/layout.mjs';

export const name = 'touch-screens';
export const slow = 60;
export const context = { hasTouch: true, isMobile: true, viewport: { width: 667, height: 375 } };

const PARTS = {
  title: '.menu-title', guide: '.menu-guide', subtitle: '.menu-subtitle', credit: '.credits', text: '.telemetry-text', hint: '.continue-hint',
  LOADING: '.loading-screen', help: '.help-overlay', viewer: '.object-viewer-overlay',
};
const READABLE = 14;
const SMALLEST = { width: 667, height: 375 };

export async function run(game) {
  let arrive;
  const held = new Promise(go => { arrive = go; });
  await game.page.route('**/audio/death.mp3', async route => { await held; await route.continue().catch(() => {}); });
  const check = (what, expected, more) => look(game, what, { parts: PARTS, expected, smallestFont: READABLE, ...more });
  const text = async () => (await game.text()).replace(/\s+/g, ' ');

  // Menu
  await game.open();
  const silent = !await game.hasSoundCard();
  const labels = [];
  for (let i = 0; i < 4; i++) {
    await game.tap(/^Difficulty/);
    labels.push((await game.text()).match(/Difficulty: (.+)/)[1].trim());
  }
  game.expect('a tap on Difficulty goes one step', labels.join() === 'Pilot,Commander,Warrior,Zylon Lord', labels);
  game.expect('the first tap allows sound: a beep and music', silent && await game.hears('beep') && await game.hears('dreadnaught'), { silent });
  await game.sounds();
  await game.tap(/^INVERT AXIS OFF$/);
  await game.page.waitForTimeout(200);
  const sounds = await game.sounds();
  game.expect('a tap on INVERT AXIS turns it on once, with one beep', await game.shows('INVERT AXIS ON') && sounds.join() === 'beep', sounds);
  for (let i = 0; i < 60 && !await game.shows('Copyright 2023 Nine Industries'); i++) await game.wait(1); // The longest line
  await game.page.waitForTimeout(2200); // It fades in on the clock of the browser
  game.expect('the longest line of the credits is there', await game.shows('Copyright 2023 Nine Industries'), await game.text());
  await check('menu', ['guide', 'title', 'subtitle', 'START GAME', 'Difficulty: Zylon Lord', 'PROLOGUE ON', 'INVERT AXIS ON', 'credit']);

  // Prologue
  await useScreen(game, SMALLEST);
  await game.tap(/^START GAME$/);
  let state = await game.wait(2.1);
  game.expect('START GAME by touch leads to the prologue', state.screen === 'prologue', state.screen);
  /** Is this text on the screen, and not scrolled away? */
  const sees = words => game.page.evaluate(w => {
    const element = [...document.querySelectorAll('.telemetry-text')].find(e => e.textContent.includes(w));
    if (!element) return false;
    // The newest letters stand in elements of their own, because they fade in
    const places = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) for (let i = 0; i < walker.currentNode.length; i++) places.push([walker.currentNode, i]);
    const start = element.textContent.indexOf(w);
    const range = document.createRange();
    range.setStart(...places[start]);
    const [node, i] = places[start + w.length - 1];
    range.setEnd(node, i + 1);
    const { top, bottom } = range.getBoundingClientRect();
    const window = element.parentElement.getBoundingClientRect();
    return top >= window.top - 1 && bottom <= window.bottom + 1;
  }, words);
  const drag = async (x, from, to) => {
    for (let i = 0; i <= 8; i++) await game.fingers({ thumb: { x, y: from + ((to - from) * i) / 8 } });
    await game.fingers({});
    await game.page.waitForTimeout(300);
  };
  // Before that there is nothing to scroll
  for (let i = 0; i < 60 && !(await game.text()).includes('You will pilot'); i++) await game.wait(0.5);
  game.expect('the text moves up while it is typed, so that the last line can be seen',
    await sees('You will pilot') && !await sees('Forty centons ago'), await game.text());
  await drag(300, 100, 280);
  await drag(300, 100, 280);
  await drag(300, 100, 280);
  await game.wait(1);
  game.expect('a finger scrolls back to its beginning, and it stays there', await sees('Forty centons ago'), 'not seen');
  await drag(300, 280, 60);
  await drag(300, 280, 60);
  await drag(300, 280, 60);
  state = await game.wait(1.1);
  game.expect('and it does not skip the story', state.screen === 'prologue', state.screen);
  for (let i = 0; i < 60 && !(await game.text()).includes('40AFFE]'); i++) await game.wait(0.5);
  await check('prologue', ['text', 'SKIP >>'], {
    also: async label => {
      await game.wait(0.2); // Until the cursor blinks. With it the text moves up on a phone that was turned
      game.expect(`${label}: the last line can be seen`, await sees('40AFFE]'), 'not seen');
    },
  });
  state = await game.tap(/^SKIP/);

  // Loading, because a file is held back
  await game.wait(2.1);
  game.expect('SKIP by touch leaves the prologue', (await game.state()).screen === 'game', state.screen);
  await check('loading', ['LOADING']);
  arrive();
  state = await game.enterGame({ ...QUIET_GALAXY, 110: 'empty', 65: [SCOUT] });
  game.expect('and leads to the game', state.playing, state.screen);

  // With a keyboard, as a tablet may have. The game is behind these
  const behind = ['PAUSE', 'FIRE', 'SHIELDS', 'VIEW', 'MAP', 'TAC', 'SPEED +', 'SPEED \u2212'];
  const inGame = { ignored: [...behind, 'text'] };
  await game.press('h');
  await check('help', ['help'], { ...inGame, also: async label => {
    const end = await game.page.locator('.help-overlay').evaluate(help => {
      help.scrollTop = help.scrollHeight;
      const range = document.createRange();
      range.selectNodeContents(help);
      const { bottom } = range.getBoundingClientRect();
      const window = help.getBoundingClientRect();
      const pause = [...document.querySelectorAll('button')].find(b => b.textContent === 'PAUSE').getBoundingClientRect();
      const fits = bottom <= window.bottom && window.top >= pause.bottom;
      help.scrollTop = 0;
      return { fits, bottom, window: window.bottom };
    });
    game.expect(`${label}: its last line can be reached, and PAUSE is free`, end.fits, end);
  } });
  await useScreen(game, SMALLEST);
  await drag(333, 280, 100);
  const scrolled = await game.page.locator('.help-overlay').evaluate(help => help.scrollTop);
  game.expect('a finger scrolls the help', scrolled > 100, scrolled);
  await game.press('h');
  await game.press('F10');
  await check('object viewer', ['viewer'], inGame);
  await game.press('F10');

  // The longest result: energy gone, with the longest rank that a lost game gives
  await game.setShip({ energyStore: 0 });
  await game.wait(14);
  game.expect('the end is told', /core containment failure Posthumous Rank: [A-Z]{4}/.test(await text()), await text());
  await check('defeat', ['text', 'hint', 'RETURN TO BASE']);
  await game.tap(/^RETURN TO BASE$/);
  state = await game.wait(4.1);
  game.expect('RETURN TO BASE by touch leads to the menu', state.screen === 'mainMenu' && await game.shows('START GAME'), state.screen);

  // And a victory, played by touch
  await game.tap(/^PROLOGUE ON$/);
  await game.tap(/^START GAME$/);
  state = await game.enterGame({ 0: 'starbase', 65: [SCOUT] });
  game.expect('without the prologue START GAME leads to the game at once', state.playing, state.screen);
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  await game.tap(/^fire/i);
  if (!await game.until(s => s.gameOver, 60)) throw new Error('The last enemy was not hit');
  await game.wait(12);
  await check('victory', ['text', 'hint', 'RETURN TO BASE']);
  await game.tap(/^RETURN TO BASE$/);
  state = await game.wait(4.1);
  game.expect('and back to the menu again', state.screen === 'mainMenu', state.screen);
}
