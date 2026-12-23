/** iOS: toggleGalacticMap(), galacticSlide(), alpha() to delta(), allQuads(), DToggle(), gridWarp() */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'galactic-map';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.sounds();
  let state = await game.press('g');
  game.expect('G opens the map', state.view === 'galacticMap' && await game.shows('ENGAGE WARP'), state.view);
  game.expect('the computer says so', (await game.sounds()).includes('galacticMap'), 'no galacticMap');
  game.expect('the first time it opens in 3D, as on iOS',
    await game.page.locator('.galactic-map-view canvas').isVisible() && !await game.page.locator('.classic-map').isVisible(), 'the flat map');
  await game.useFlatMap();
  await game.screenshot('map');
  const cells = (await game.page.locator('.classic-map > div').allInnerTexts()).map(t => t.trim());
  game.expect('it shows 128 sectors with starbases and enemies in place',
    cells.length === 128 && [0, 40, 90, 127].every(i => cells[i] === '\u2726') && [65, 110].every(i => cells[i] === '\u2666'), cells.join(''));

  await signSizes(game);

  const from = state.target;
  const targets = [];
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp']) targets.push((await game.press(key)).target - from);
  game.expect('arrows move the target by a sector or a row', targets.join() === '1,0,16,0', targets);
  state = await game.chooseSector(100);
  game.expect('a click chooses a sector', state.target === 100 && await game.shows('Target: DELTA 5'), state.target);
  await game.page.locator('input[type=range]').focus();
  state = await game.press('ArrowRight');
  game.expect('an arrow moves the target once after using the slider', state.target === 101, state.target);

  await game.sounds();
  await game.click('ALPHA');
  state = await game.step(1);
  const said = (await game.sounds()).join();
  game.expect('a quadrant button goes to that quadrant and names it, without a beep', state.target < 32 && said === 'AlphaSector', [state.target, said]);
  await game.click('ALL');
  const announced = (await game.sounds()).join();
  game.expect('ALL says "galactic map"', announced === 'galacticMap', announced);
  if (game.expect('a button switches to the 3D map', await game.page.getByRole('button', { name: /^[23]D$/ }).count() > 0, 'no 2D/3D button')) {
    await look3D(game);
  } else game.cannotCheck('the 3D map', 'a button switches to the 3D map');

  await game.chooseSector(state.sector);
  await game.sounds();
  for (const key of ['Enter', 'NumpadEnter']) {
    state = await game.press(key);
    game.expect(`${key}: a warp to the own sector is refused with the failure sound`, !state.warping && (await game.sounds()).includes('torpedo_fail'), 'refused in silence');
  }
  state = await game.press('g');
  game.expect('G closes the map', state.view === 'foreView' && !await game.shows('ENGAGE WARP'), state.view);

  await game.press('g');
  const speed = state.speed;
  await game.press('v');
  state = await game.press('5');
  game.expect('view and speed keys do nothing on the map', state.view === 'galacticMap' && state.speed === speed, [state.view, state.speed]);
  state = await game.press('f');
  game.expect('shields do, because the fight goes on', state.shieldsUp, state.shieldsUp);
  await game.press('g');

  await game.page.keyboard.down('d');
  await game.step(3);
  state = await game.press('g');
  const turned = state.rotation;
  await game.page.keyboard.up('d');
  await game.press('g');
  state = await game.step(5);
  game.expect('a key released on the map no longer turns the ship', turned[1] > 0.005 && state.rotation.join() === turned.join(), { turned, now: state.rotation });
}

/** iOS: ClassicMap.swift: signs of 24 x 24 points in cells of a ninth of the height of the screen, so a little more than half */
async function signSizes(game) {
  const sizes = {};
  for (const [width, height] of [[1920, 1080], [1280, 720], [2560, 1080], [960, 540]]) {
    await game.resize({ width, height });
    for (const [what, sector, isIt] of [
      ['enemy', 65, c => c >> 16 > 150 && (c & 255) < 90], ['starbase', 40, c => (c & 255) > 150 && c >> 16 < 90],
    ]) {
      const box = await game.page.locator('.classic-map > div').nth(sector).boundingBox();
      const clip = { x: Math.ceil(box.x), y: Math.ceil(box.y), width: Math.floor(box.width), height: Math.floor(box.height) };
      const lit = (await game.colours(clip)).flatMap((c, i) => (isIt(c) ? [[i % clip.width, Math.floor(i / clip.width)]] : []));
      const [w, h] = [0, 1].map(axis => 1 + Math.max(...lit.map(p => p[axis])) - Math.min(...lit.map(p => p[axis])));
      sizes[`${what} at ${width} x ${height}`] = [w / clip.width, h / clip.height].map(share => Number(share.toFixed(2)));
    }
    await game.screenshot(`signs-${width}x${height}`);
  }
  game.expect('enemies and starbases are as large on the flat map as on iOS, whatever the size of the window',
    Object.values(sizes).every(shares => Math.max(...shares) >= 0.45 && Math.max(...shares) <= 0.7), sizes);
}

/** iOS: GalaxyMapDisplay.swift, mapPan(), mapZoom(). Seen from the front, sector 1 of each quadrant is on the left */
async function look3D(game) {
  const map = game.page.locator('.galactic-map-view');
  const { x, y, width, height } = await map.boundingBox();
  await game.click('BETA');
  await game.sounds();
  await game.click('3D');
  let state = await game.step(1);
  game.expect('3D beeps, shows a picture instead of the grid and keeps the target',
    state.target === 48 && await map.locator('canvas').isVisible() && !await game.page.locator('.classic-map').isVisible() && (await game.sounds()).join() === 'beep',
    state.target);
  await game.screenshot('3d-beta');
  await game.click('ALL');
  await game.step(1);
  await game.screenshot('3d');

  /** Where the red of the target is, or null */
  const redAt = async () => {
    const clip = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
    const places = (await game.colours(clip)).flatMap((c, i) => {
      const [r, g, b] = [c >> 16, (c >> 8) & 255, c & 255];
      return r > 90 && g < 45 && b < 45 ? [[i % clip.width, Math.floor(i / clip.width)]] : [];
    });
    return places.length < 30 ? null : [0, 1].map(axis => Math.round(places.reduce((sum, p) => sum + p[axis], 0) / places.length));
  };
  const place = {};
  for (const [sector, keys] of [[48, []], [51, ['ArrowRight', 'ArrowRight', 'ArrowRight']]]) {
    for (const key of keys) state = await game.press(key);
    place[sector] = await redAt();
  }
  game.expect('the target moves to the right with the right arrow, as on the flat map', state.target === 51 && place[51]?.[0] > place[48]?.[0] + 30, place);

  const middle = [x + width / 2, y + height / 2];
  await game.page.mouse.move(...middle);
  await game.page.mouse.down();
  await game.page.mouse.move(middle[0] + 20, middle[1]);
  state = await game.step(1);
  const dragged = await redAt();
  await game.page.mouse.up();
  await game.screenshot('3d-turned');
  game.expect('dragging to the right turns the near side to the right, and chooses nothing', dragged?.[0] > place[51][0] + 20 && state.target === 51, { before: place[51], dragged });

  await game.click('BETA'); // Without the outer quadrant in front of it, the lower layer can be seen and clicked
  await game.page.mouse.click(x + dragged[0], y + dragged[1] + 12); // Its outer side. The top is under the upper layer
  state = await game.step(1);
  game.expect('a click on the picture chooses the sector there', state.target === 51, state.target);
  await game.click('ALL');

  await game.press('g');
  game.expect('closed, it leaves nothing on the page', await game.page.locator('.galactic-map-view canvas').count() === 0, 'a canvas');
  await game.press('g');
  game.expect('it is still in 3D when it opens again', await map.locator('canvas').isVisible(), '2D');
  await game.click('2D');
  await game.step(1);
  game.expect('2D brings the grid back', await game.page.locator('.classic-map').isVisible() && await map.locator('canvas').count() === 0, 'no grid');
  await game.press('g');
  await game.press('g');
  game.expect('and the flat map too is still chosen when it opens again', await game.page.locator('.classic-map').isVisible(), 'the 3D map');
}
