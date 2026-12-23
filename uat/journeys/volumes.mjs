/**
 * How loud iOS plays each sound (AVAudioPlayer.volume). Where the Swift code sets none, it is 1.
 * tools/port_audio.py compares the files themselves.
 */
import { SCOUT, QUIET_GALAXY } from '../driver.mjs';

export const name = 'volumes';

export async function run(game) {
  await game.start({ galaxy: { ...QUIET_GALAXY, 65: [SCOUT] } });
  game.expect('every sound file can be decoded', (await game.undecodable()).length === 0, await game.undecodable());
  await game.warpTo(65);
  await game.holdEnemy(0, [0, 0, -30]);
  await game.press('g');
  await game.press('g');
  await game.press('f');
  await game.orderEnemyToFire(0);
  await game.until(s => s.shieldStrength < 100, 100);
  await game.press('f');
  for (let i = 0; i < 7; i++) await game.press('Space');
  await game.until(s => s.enemies.length === 0, 60);
  for (const [sound, volume] of Object.entries({
    ship_hum: 1, photon_sound: 1, torpedo_fail: 0.5, beep: 0.5, shieldsUp: 0.5, shieldsDown: 0.5,
    forcefieldHit: 0.6, galacticMap: 0.5, warpStart: 0.9, entering_sector: 1,
  })) {
    const heard = await game.volume(sound);
    game.expect(`${sound} plays at ${volume}`, heard === volume, heard ?? 'never played');
  }
}
