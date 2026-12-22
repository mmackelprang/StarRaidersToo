export const name = 'prologue-full';
export const context = { viewport: { width: 1280, height: 720 } };

/** The place of every letter that can be read now, as [letter, x, y] */
const letters = game => game.page.evaluate(() => {
  const text = [...document.querySelectorAll('.telemetry-text')].find(e => e.checkVisibility());
  const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  const found = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (getComputedStyle(node.parentElement).position === 'absolute') continue; // The cursor
    for (let i = 0; i < node.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const { x, y } = range.getBoundingClientRect();
      found.push([node.data[i], x, y]);
    }
  }
  return found;
});

export async function run(game) {
  await game.open();
  await game.click('START GAME');
  await game.wait(2);
  const first = [];
  const moved = [];
  let last = 0;
  for (let i = 0; i < 190; i++) { // 38 seconds
    await game.wait(0.2);
    const now = await letters(game);
    if (now.length < last) moved.push(`${last} letters became ${now.length}`);
    last = now.length;
    now.forEach(([letter, x, y], n) => {
      if (/\s/.test(letter)) return;
      first[n] ??= [x, y];
      if (Math.max(Math.abs(x - first[n][0]), Math.abs(y - first[n][1])) > 0.01) moved.push([n, letter, first[n], [x, y]]);
    });
  }
  game.expect('no letter of the story moves once it is there, from the first to the last', last > 600 && moved.length === 0, { last, moved: moved.slice(0, 5) });
  game.expect('the story reaches its end', await game.shows('SAVE THE ZYLON RACE'), await game.text());
  let state = await game.state();
  for (let s = 0; s < 20 && state.screen !== 'game'; s++) state = await game.wait(1);
  game.expect('then the game starts by itself', state.screen === 'game', state.screen);
}
