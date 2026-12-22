/**
 * The list of sounds, and the only place that loads them.
 */

import { AudioManager } from '@/audio/AudioManager';

const AUDIO_BASE = 'audio/';

/** Most of the bytes, so they come last. A screen starts its music as soon as it is there */
export const MUSIC = ['dreadnaught', 'zylonHope'] as const;

/** Effects and voices, each the name of its file. The menu and the prologue need the first two at once */
export const EFFECTS = [
  'beep',
  'wopr',

  // Ship / engine
  'ship_hum',

  // Torpedoes
  'photon_sound',
  'torpedo_fail',

  // Explosions
  'explosion',
  'explosion2',
  'explosion3',
  'explosion4',
  'death',

  // Shields
  'shieldsUp',
  'shieldsDown',
  'forcefieldHit',
  'hullHit',
  'shipHullHit',
  'shields',

  // UI / alerts
  'alert',
  'enemyAlert',
  'badIdea',
  'refuelComplete',
  'galacticMap',

  // Warp
  'warpStart',
  'warpEnd',
  'warpStartStop',

  // Telemetry
  'wopr2',

  // Voice — sector entry
  'entering_sector',
  'alpha',
  'beta',
  'gamma',
  'delta',
  'alpha_2',
  'beta_2',
  'gamma_2',
  'delta_2',
  'AlphaSector',
  'BetaSector',
  'GammaSector',
  'DeltaSector',

  // Voice — numbers
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',

  // Voice — shield status
  'Shields10',
  'Shields20',
  'Shields30',
  'Shields40',
  'Shields50',
  'Shields60',
  'Shields70',
  'Shields80',
  'Shields90',
  'Shields100',
  'ShieldsFailure',
  'percent',

  // Voice — damage reports
  'ReallyreallyBad',
  'babelfishCircuitFailure',
  'empathyCircuitDamaged',
  'genderIdentityEnforcement',
  'gridCoreFailureImminent',
  'gridwarpGovernorMalfunction',
  'innerHullFailure',
  'outerHullFailure',
  'plasmaManifoldFailure',
  'proximateImprobabilityDriveDetected',
  'viralIntrusionDetected',

  // Voice — station destroyed
  'alphaStationDestroyed',
  'betaStationDestroyed',
  'gammaStationDestroyed',
  'deltaStationDestroyed',
] as const;

/**
 * Load all sounds that are not there yet. It never fails: a sound that is missing is not heard.
 * main.ts calls it when the page opens, and every game waits for it.
 */
export async function preloadAllAudio(audioManager: AudioManager): Promise<void> {
  await Promise.all([...EFFECTS, ...MUSIC].map((name) => audioManager.loadSound(name, `${AUDIO_BASE}${name}.mp3`)));
}
