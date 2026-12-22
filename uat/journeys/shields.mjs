/** iOS: toggleShields(), zylonShipHitBy(), HUD.swift */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'shields';

const hit = async game => {
  await game.holdEnemy(0, [0, 0, -30]);
  await game.orderEnemyToFire(0);
  await game.step(1);
  return game.until(s => s.torpedoes.length === 0, 100);
};

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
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
  }
  game.expect('a hit flashes the shields', brightest > up[2] + 10, { normal: up[2], brightest });
  sounds.push(...await game.sounds());
  game.expect('the computer says how strong they still are', sounds.some(s => /^Shields\d/.test(s)), sounds);

  await game.setShip({ shieldStrength: 5 });
  await game.tones();
  state = await hit(game);
  await game.wait(1.5);
  sounds = await game.sounds();
  game.expect('a hit at the last points destroys the shields', !state?.shieldsUp && !state?.gameOver, state?.shieldStrength);
  game.expect('SHIELD FAILURE! is shown and sounds an alarm', await game.shows('SHIELD FAILURE') && (sounds.includes('alert') || await game.tones() > 0), { text: await game.text(), sounds });
  await game.screenshot('failure');
  state = await game.press('f');
  game.expect('destroyed shields cannot be raised', !state.shieldsUp, `up, with strength ${state.shieldStrength}`);
}
