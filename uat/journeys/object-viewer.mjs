/** The F10 viewer, which iOS does not have */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'object-viewer';

const isDome = (r, g, b) => b > 120 && b > 1.5 * r;
/** What tells the pixels of each object from the black of space and the green of texts and crosshairs */
const OBJECTS = [
  { name: 'Humon Scout', look: 'steel', is: (r, g, b) => r > 60 && b > 1.05 * r && b < 1.5 * r },
  { name: 'Humon Fighter', look: 'bronze', is: (r, g, b) => r > 60 && r > 1.1 * g && g > 1.1 * b },
  { name: 'Humon Destroyer', look: 'bronze', is: (r, g, b) => r > 60 && r > 1.1 * g && g > 1.1 * b },
  { name: 'Zylon Station', look: 'blue on its domes', is: isDome },
  { name: 'Zylon Torpedo', look: 'cyan', is: (r, g, b) => r < 100 && g > 150 && b > 200 },
  { name: 'Humon Torpedo', look: 'orange-red', is: (r, g, b) => r > 200 && g < 130 && b < 80 },
];
/** Around the middle, without the title */
const MIDDLE = { x: 300, y: 160, width: 360, height: 260 };
/** Where the torpedo in flight was to be seen, away from every object */
const ASIDE = { x: 720, y: 160, width: 240, height: 340 };
const ENOUGH = 2000;
/** Where the dome of the station that is nearest to the camera is, in front of the big one */
const NEAR_DOME = { x: 180, y: 300, width: 600, height: 200 };

const channels = pixel => [pixel >> 16, (pixel >> 8) & 255, pixel & 255];

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 75: [SCOUT] } });
  await game.modelsLoaded();
  await game.press('Space');
  const fired = await game.step(12);
  const before = await game.press('F10');
  game.expect('F10 opens it and stops the game', before.paused && await game.shows('OBJECT VIEWER'), before.paused);

  /** The mean colour of each object, as [red, green, blue] */
  const colours = [];
  const inside = [];
  for (const [i, object] of OBJECTS.entries()) {
    const isNamed = await game.shows(`${object.name} (${i + 1}/${OBJECTS.length})`);
    await game.step(60);
    const count = (await game.colours(MIDDLE)).filter(p => object.is(...channels(p))).length;
    game.expect(`it shows the ${object.name}, ${object.look}`, isNamed && count > ENOUGH, { isNamed, count });
    inside.push((await game.colours(ASIDE)).reduce((most, p) => Math.max(most, ...channels(p)), 0));
    colours.push(await game.colour(MIDDLE));
    await game.screenshot(`object-${i + 1}`);
    await game.press('n');
  }
  game.expect('N comes back to the first', await game.shows('Humon Scout (1/6)'), await game.text());
  game.expect('nothing of the game is in the picture, such as a torpedo in flight',
    fired.torpedoes.length === 1 && inside.every(brightest => brightest < 10), inside);

  for (let i = 0; i < 3; i++) await game.press('n');
  /** How far the nearest dome of the station goes to the right when the camera moves, in pixels */
  const domeAt = async (...keys) => {
    await game.press('r');
    for (const key of keys) await game.press(key);
    const places = (await game.colours(NEAR_DOME)).flatMap((p, i) => (isDome(...channels(p)) ? [i % NEAR_DOME.width] : []));
    return Math.round(places.reduce((sum, x) => sum + x, 0) / places.length);
  };
  const start = await domeAt();
  const dome = { left: await domeAt('ArrowLeft', 'ArrowLeft', 'ArrowLeft') - start, right: await domeAt('ArrowRight', 'ArrowRight', 'ArrowRight') - start };
  game.expect('the camera goes where the arrow points, so the near side goes the other way', dome.left > 20 && dome.right < -20, dome);

  let state = await game.press('Escape');
  game.expect('Escape goes back to the game', !state.paused && !await game.shows('OBJECT VIEWER'), state.paused);
  const cyan = (await game.colours({ x: 480, y: 270, width: 400, height: 200 })).filter(p => OBJECTS[4].is(...channels(p))).length;
  game.expect('and the torpedo flies on where it can be seen', state.torpedoes.length === 1 && cyan > 0, [state.torpedoes, cyan]);
  await game.press('F10');
  state = await game.press('F10');
  game.expect('F10 goes back too', !state.paused && !await game.shows('OBJECT VIEWER'), state.paused);

  // With everything on that the game can lay over its picture
  await game.press('f');
  await game.press('t');
  await game.press('F10');
  const withShields = [];
  for (let i = 0; i < OBJECTS.length; i++) {
    await game.step(60);
    withShields.push(await game.colour(MIDDLE));
    if (i === 0) await game.screenshot('shields-up');
    await game.press('n');
  }
  game.expect('with the shields up the objects have the same colours',
    withShields.flat().every((value, i) => Math.abs(value - colours.flat()[i]) < 1), { colours, withShields });
  const readouts = ['SPD:', 'Enemies In Sector', 'SECTOR CLEARED'];
  const shown = async () => Promise.all(readouts.map(text => game.shows(text)));
  game.expect('HUD and tactical display are hidden', !(await shown()).some(Boolean), await shown());
  state = await game.press('Escape');
  const [red, , blue] = await game.colour();
  game.expect('and come back with the tint of the shields', state.shieldsUp && blue > red + 20 && (await shown()).every(Boolean),
    [state.shieldsUp, red, blue, await shown()]);

  for (const [key, what, text] of [['g', 'the map', 'ENGAGE WARP'], ['h', 'the help', 'CONTROLS']]) {
    await game.press(key);
    state = await game.press('F10');
    const isRefused = !state.paused && !await game.shows('ESC/F10 Exit') && await game.shows(text); // The help names the viewer too
    await game.press(key);
    game.expect(`with ${what} open F10 is refused, and the key still closes it`, isRefused && !await game.shows(text), [isRefused, state.paused]);
  }

  await game.engageWarp(75);
  state = await game.press('F10');
  game.expect('during a warp F10 is refused', state.warping && !state.paused && !await game.shows('OBJECT VIEWER'), [state.warping, state.paused]);
  await game.wait(7.2);
  state = await game.press('F10');
  game.expect('and after the arrival it works again', state.paused && await game.shows('OBJECT VIEWER'), state.paused);
}
