/** Not on iOS: a fleet sets out for a starbase, and the player stops it. The rules are in docs/uat/README.md */
import { SCOUT } from '../driver.mjs';
import { ringPixels, rings } from '../lib/map.mjs';

export const name = 'raid';
export const slow = 35;

/** As Lord, where a fleet moves every 16 seconds and an attack by one ship lasts 55. No starbase but these can be reached */
const GALAXY = { 70: 'starbase', 72: [SCOUT], 14: 'starbase', 11: [SCOUT], 127: 'starbase', 110: [SCOUT] };
const ATTACK = 'STARBASE GAMMA 7 UNDER ATTACK FROM GAMMA 8';

async function destroyFleet(game) {
  await game.press('0');
  await holdFleet(game);
  await game.press('Space');
  if (!await game.until(s => s.enemies.length === 0, 60)) throw new Error('The torpedo missed');
}

/** Without this the scout would shoot the ship, which has no shields up */
const holdFleet = game => game.holdEnemy(0, [0, 0, -40]);

/** How much of the yellow of the line can be seen where it stands: 0 if something lies over it */
async function yellowOfLine(game) {
  const box = await game.page.locator('.raid-line').boundingBox();
  const clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  return (await game.colours(clip)).filter(c => c >> 16 > 200 && ((c >> 8) & 255) > 150 && (c & 255) < 60).length;
}

export async function run(game) {
  await game.start({ difficulty: 'Zylon Lord', galaxy: GALAXY });

  // Intercepted. First, so that no quiet time after an attack can be the reason that no line comes
  await game.sounds();
  await game.beginRaid(11, 14);
  await game.press('g');
  game.expect('the map in 3D rings a fleet that sets out', await ringPixels(game) > 10, await ringPixels(game));
  await game.useFlatMap();
  const before = await rings(game);
  await game.wait(16.2);
  const after = await rings(game);
  game.expect('the flat map rings fleet and starbase, dashed, and follows the fleet while it is open',
    JSON.stringify([before, after]) === JSON.stringify([{ 11: 'dashed', 14: 'dashed' }, { 12: 'dashed', 14: 'dashed' }]), { before, after });
  await game.screenshot('on its way');
  await game.chooseSector(12);
  await game.press('Enter');
  let state = await game.wait(7.2);
  const found = state.enemies.length;
  await game.press('0');
  await holdFleet(game);
  state = await game.wait(10); // It would have moved on by now
  game.expect('whoever warps to the fleet finds it, and it does not slip away', found === 1 && state.enemies.length === 1 && state.raids[0]?.fleet === 12, state.raids);
  await destroyFleet(game);
  const lines = new Set([await game.raidLine()]);
  for (let i = 0; i < 6; i++) { // Longer than the 16 seconds until its next move, which would have begun the attack
    state = await game.wait(3);
    lines.add(await game.raidLine());
  }
  game.expect('a fleet destroyed on its way never attacks: no line and no alarm, and the starbase stands',
    [...lines].join() === '' && !(await game.sounds()).includes('alert') && state.raids.length === 0 && state.galaxy[14].type === 'starbase', [...lines]);

  // Beaten off
  await game.beginRaid(72, 70);
  await game.press('g');
  await game.wait(15.5);
  game.expect('nothing but the map tells of a fleet on its way', await game.raidLine() === '', await game.raidLine());
  await game.sounds();
  if (!await game.until(s => s.raids[0].secondsLeft !== null, 60)) throw new Error('The attack did not begin');
  await game.step(1);
  game.expect('next to the starbase the fleet attacks, and a line names both sectors and the time left', await game.raidLine() === `${ATTACK} 0:55`, await game.raidLine());
  const marks = await rings(game);
  game.expect('the rings are closed now', JSON.stringify(marks) === JSON.stringify({ 70: 'solid', 71: 'solid' }), marks);
  const seen = { flat: await yellowOfLine(game) };
  await game.screenshot('attack over the map');
  await game.click('3D');
  await game.step(1);
  seen['3D'] = await yellowOfLine(game);
  await game.screenshot('attack over the 3D map');
  await game.useFlatMap();
  await game.chooseSector(71);
  await game.press('Enter');
  await game.wait(3);
  const inWarp = await game.raidLine();
  state = await game.wait(4.2);
  seen.flight = await yellowOfLine(game);
  game.expect('the line can be read over both maps and in flight', Object.values(seen).every(pixels => pixels > 200), seen);
  const left = `0:${Math.ceil(state.raids[0].secondsLeft)}`;
  game.expect('the time runs on during the warp, and is right', inWarp.startsWith(ATTACK) && await game.raidLine() === `${ATTACK} ${left}` && state.raids[0].secondsLeft < 48,
    [inWarp, await game.raidLine(), left]);
  game.expect('the fleet is in the sector that the line names', state.sector === 71 && state.enemies.length === 1, state.enemies);
  await game.screenshot('attack');
  await destroyFleet(game);
  state = await game.step(2);
  game.expect('its end saves the starbase, and the line says so',
    await game.raidLine() === 'STARBASE GAMMA 7 IS SAFE' && state.raids.length === 0 && state.galaxy[70].type === 'starbase', await game.raidLine());
  await game.screenshot('safe');
  await game.wait(3.5);
  const stays = await game.raidLine();
  await game.wait(0.6);
  game.expect('for 4 seconds', stays !== '' && await game.raidLine() === '', [stays, await game.raidLine()]);
  const sounds = await game.sounds();
  game.expect('the alarm sounded once', sounds.filter(s => s === 'alert').length === 1, sounds);
}
