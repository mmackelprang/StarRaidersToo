/** iOS: toggleShields(), zylonShipHitBy(), HUD.swift */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'shields';
export const slow = 45;

const hit = async game => {
  await game.holdEnemy(0, [0, 0, -30]);
  await game.orderEnemyToFire(0);
  await game.step(1);
  return game.until(s => s.torpedoes.length === 0, 100);
};

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT], 66: 'starbase', 67: [SCOUT] } });
  await game.warpTo(65);
  await game.press('0'); // Or the enemy comes closer and changes the colours that are compared below
  await game.holdEnemy(0, [0, 0, -80]);
  await game.sounds();
  const down = await game.colour();
  let state = await game.press('f');
  const up = await game.colour();
  game.expect('F raises the shields', state.shieldsUp && (await game.sounds()).includes('shieldsUp'), state.shieldsUp);
  game.expect('raised shields tint the view blue, lowered ones do not', up[2] > down[2] + 5, { down, up });
  await game.screenshot('up');

  await game.sounds();
  state = await hit(game);
  let sounds = await game.sounds();
  game.expect('they take the hit: 5 points as Cadet', state?.shieldStrength === 95 && !state.gameOver, state?.shieldStrength);
  game.expect('a hit sounds', sounds.includes('forcefieldHit'), sounds);
  let brightest = 0;
  for (let i = 0; i < 12; i++) {
    brightest = Math.max(brightest, (await game.colour())[2]);
    await game.step(2);
    if (i === 5) await game.screenshot('hit');
  }
  game.expect('a hit flashes the shields', brightest > up[2] + 10, { normal: up[2], brightest });
  await game.wait(3); // The voice may still be naming the sector
  sounds.push(...await game.sounds());
  game.expect('the computer says how strong they still are', sounds.some(s => /^Shields\d/.test(s)), sounds);

  await game.setShip({ shieldStrength: 5 });
  state = await hit(game);
  await game.wait(2.5); // It blinks: gone after 1 second, back after 2, as alert() in HUD.swift
  sounds = await game.sounds();
  game.expect('a hit at the last points destroys the shields', !state?.shieldsUp && !state?.gameOver, state?.shieldStrength);
  await game.wait(4);
  const later = await game.sounds();
  game.expect('the alarm sounds once, not again and again', !later.includes('alert'), later);
  await game.wait(0.1);
  game.expect('SHIELD FAILURE! is shown and sounds an alarm', await game.shows('SHIELD FAILURE') && sounds.includes('alert'), { text: await game.text(), sounds });
  await game.screenshot('failure');
  game.expect('the voice says so', sounds.includes('ShieldsFailure'), sounds);
  const failed = await game.colour();
  game.expect('and the blue tint is gone', failed[2] < up[2] - 5, { up, failed });
  state = await game.press('f');
  game.expect('destroyed shields cannot be raised', !state.shieldsUp, `up, with strength ${state.shieldStrength}`);
  game.expect('trying it gives the failure sound', (await game.sounds()).includes('torpedo_fail'), 'no torpedo_fail');

  /** Also while the text is dark for a second, because it blinks */
  const alarmed = async () => {
    for (let i = 0; i < 4; i++) {
      if (await game.shows('SHIELD FAILURE')) return true;
      await game.wait(0.5);
    }
    return false;
  };
  await game.press('Space');
  state = await game.until(s => s.enemies.length === 0, 60);
  game.expect('the alert outlasts the last enemy', state && await alarmed(), await game.text());
  await game.warpTo(66);
  game.expect('a warp ends the alert', !await alarmed(), 'still shown');
  await game.wait(8.1);
  state = await game.press('f');
  game.expect('after a repair they can be raised again', state.shieldsUp && state.shieldStrength === 100, state.shieldStrength);

  await game.warpTo(67);
  await game.setShip({ shieldStrength: 5 });
  await hit(game);
  game.expect('a second failure raises the alert too', await alarmed(), await game.text());
  state = await hit(game);
  game.expect('the end of the game ends it', !await alarmed(), await game.text());
}
