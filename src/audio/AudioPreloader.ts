/**
 * The list of sounds, and the only place that loads them.
 */

import { AudioManager } from '@/audio/AudioManager';
import { type Progress, waitForAll } from '@/core/Loading';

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

/** The effects first */
export const ALL_AUDIO = [...EFFECTS, ...MUSIC] as const;

const load = (audioManager: AudioManager, name: string) => audioManager.loadSound(name, `${AUDIO_BASE}${name}.mp3`);

/**
 * Load the sounds that are not there yet, however long it takes, and return the names of those that failed.
 * main.ts does that when the page opens. Sounds are decoded only after the first click.
 */
export async function loadAudio(audioManager: AudioManager, names: readonly string[]): Promise<string[]> {
  const sounds = await Promise.all(names.map((name) => load(audioManager, name)));
  return names.filter((_, i) => !sounds[i]);
}

/**
 * The same for who cannot go on without them, but never for long: see PATIENCE. Returns the names of those that
 * are not there. It waits for each sound only once: one that was in vain is tried again, but in the background.
 */
export async function preloadAudio(
  audioManager: AudioManager,
  names: readonly string[],
  onProgress: Progress = () => {},
): Promise<string[]> {
  const loads: Promise<unknown>[] = [];
  for (const name of names) {
    if (audioManager.hasSound(name)) continue;
    const sound = load(audioManager, name);
    if (!audioManager.waitedInVain.has(name)) loads.push(sound);
  }
  const others = names.length - loads.length;
  await waitForAll(loads, (done) => onProgress(others + done, names.length));

  const missing = names.filter((name) => !audioManager.hasSound(name));
  for (const name of missing) audioManager.waitedInVain.add(name);
  return missing;
}

/** For who looks into the console because something cannot be heard */
export function warnOfMissing(names: readonly string[]): void {
  if (names.length > 0) console.warn(`Sounds that could not be loaded: ${names.join(', ')}`);
}
