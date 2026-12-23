/**
 * How loud iOS plays each sound (AVAudioPlayer.volume), from 0 to 1. A sound that is not here plays
 * at 1, as an AVAudioPlayer does: the voices of the shields and of the sector's name among them.
 */

const all = (volume: number, names: string[]): Record<string, number> =>
  Object.fromEntries(names.map((name) => [name, volume]));

export const VOLUMES: Record<string, number> = {
  // computerBeepSound() and envSound() in ZylonGameViewController.swift and Kohai.swift, and Kohai.speak()
  ...all(0.5, [
    'beep', 'torpedo_fail', 'enemyAlert', 'alert', 'refuelComplete', 'shieldsUp', 'shieldsDown',
    'galacticMap', 'badIdea', 'AlphaSector', 'BetaSector', 'GammaSector', 'DeltaSector',
  ]),
  // environmentSound() and finalExplosionSound() in UtilityFunctions.swift
  ...all(0.6, ['forcefieldHit', 'hullHit', 'death', 'explosion', 'explosion2', 'explosion3', 'explosion4']),
  // setupGridWarpEngineSounds()
  ...all(0.9, ['warpStart', 'warpEnd']),
  // playEngineSound(volume: 1), and players whose volume nobody sets
  ...all(1, ['ship_hum', 'photon_sound', 'wopr', 'dreadnaught', 'zylonHope', 'entering_sector']),
};

export const volumeOf = (name: string): number => VOLUMES[name] ?? 1;

/** Of its usual volume, while the voice speaks. On iOS no voice says that the shields failed */
const BEHIND_VOICE = 0.3;

export const alertVolume = (voiceSpeaks: boolean): number => volumeOf('alert') * (voiceSpeaks ? BEHIND_VOICE : 1);
