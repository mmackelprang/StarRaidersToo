/**
 * iOS: turnShip() and updateStars() in ZylonGameViewController.swift.
 * Pushing right turns the ship right, so everything ahead moves to the left of the screen.
 * Pushing up moves everything up, as with a flight stick.
 */
import { onScreen } from '../lib/aim.mjs';
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'steering';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  await game.warpTo(65);
  await game.press('0');
  const after = async key => {
    await game.holdEnemy(0, [0, 0, -50]);
    await game.step(1);
    const from = await onScreen(game);
    await game.hold(key, 10);
    const to = await onScreen(game);
    return { x: to.x - from.x, y: to.y - from.y };
  };
  for (const [keys, direction, moved] of [
    [['d', 'ArrowRight'], 'right turns right: the view moves left', d => d.x < -10],
    [['a', 'ArrowLeft'], 'left turns left: the view moves right', d => d.x > 10],
    [['w', 'ArrowUp'], 'up moves the view up', d => d.y < -10],
    [['s', 'ArrowDown'], 'down moves the view down', d => d.y > 10],
  ]) {
    for (const key of keys) {
      const d = await after(key);
      game.expect(`${key}: ${direction}`, moved(d), d);
    }
  }

  await game.hold('d', 200); // A quarter of a turn: 0.008 in each step
  const up = await after('w');
  game.expect('w: up moves the view straight up after a turn too', up.y < -10 && Math.abs(up.x) < 3, up);

  // As to enlarge the page, or to mark all of it
  const { keyboard } = game.page;
  const still = await game.state();
  await keyboard.down('Control');
  await keyboard.press('Digit3');
  await keyboard.down('a');
  const shortcut = await game.step(10);
  await keyboard.up('Control'); // Before the key itself, which the browser now repeats without it
  await keyboard.down('a');
  await game.step(10);
  await keyboard.up('a');
  const { rotation: after10 } = await game.state();
  game.expect('nor when Ctrl comes up first and the key is held longer', after10[1] === still.rotation[1], [still.rotation, after10]);
  game.expect('a shortcut of the browser neither steers nor sets the speed',
    shortcut.speed === still.speed && shortcut.rotation[1] === still.rotation[1], [still.speed, shortcut.speed, still.rotation, shortcut.rotation]);

  await game.press('9');
  const before = await game.hold('d', 100);
  const later = await game.step(5);
  const drift = later.stars.map((s, i) => s.map((v, axis) => v - before.stars[i][axis])).filter(d => Math.hypot(...d) < 50);
  game.expect('after turning, stars still stream towards the player',
    drift.length > 0 && drift.every(([x, y, z]) => z > 0 && Math.hypot(x, y) < 0.1 * z), drift.slice(0, 3));
}
