/**
 * One-shot sound effects — explosions, shields, beeps, alerts.
 * Ported from UtilityFunctions.swift and ZylonGameViewController.swift.
 *
 * All effects route through AudioManager.playOneShot() which creates
 * a buffer source, connects to master gain, and fires once. volumes.ts says how loud.
 */

import { AudioManager } from '@/audio/AudioManager';
import { alertVolume } from '@/audio/volumes';
import { randIntRange } from '@/utils/MathUtils';

const EXPLOSION_VARIANTS = ['explosion', 'explosion2', 'explosion3', 'explosion4'];

export class SoundEffects {
  private audioManager: AudioManager;
  private modeSound: AudioBufferSourceNode | null = null;

  constructor(audioManager: AudioManager) {
    this.audioManager = audioManager;
  }

  /** UI beep — button presses, mode changes */
  beep(): void {
    this.audioManager.playOneShot('beep');
  }

  /** Random explosion from 4 variants */
  explosion(): void {
    const variant = EXPLOSION_VARIANTS[randIntRange(0, 3)];
    this.audioManager.playOneShot(variant);
  }

  /** Final death explosion */
  deathExplosion(): void {
    this.audioManager.playOneShot('death');
  }

  /** Shields up sound */
  shieldsUp(): void {
    this.audioManager.playOneShot('shieldsUp');
  }

  /** Shields down sound */
  shieldsDown(): void {
    this.audioManager.playOneShot('shieldsDown');
  }

  /** Forcefield hit sound */
  shieldHit(): void {
    this.audioManager.playOneShot('forcefieldHit');
  }

  /** Hull hit sound */
  hullHit(): void {
    this.audioManager.playOneShot('hullHit');
  }

  /** Alert sound, quieter while the voice speaks */
  alert(voiceSpeaks = false): void {
    this.audioManager.playOneShot('alert', alertVolume(voiceSpeaks));
  }

  /** All-clear: the last enemy of a sector is destroyed, as in decrementEnemyCount() */
  enemyAlert(): void {
    this.audioManager.playOneShot('enemyAlert');
  }

  /** Torpedo fail sound */
  torpedoFail(): void {
    this.audioManager.playOneShot('torpedo_fail');
  }

  /** Refuel complete */
  refuelComplete(): void {
    this.audioManager.playOneShot('refuelComplete');
  }

  /** Bad idea — destroying own station */
  badIdea(): void {
    this.audioManager.playOneShot('badIdea');
  }

  /** God mode goes on or off. The game uses these two voices for nothing else. During a pause they wait for its end */
  godMode(on: boolean): void {
    this.modeSound?.stop();
    this.modeSound = this.audioManager.playSound(on ? 'proximateImprobabilityDriveDetected' : 'gridwarpGovernorMalfunction');
  }

  /** Play a clip by its name */
  playClip(name: string): void {
    this.audioManager.playOneShot(name);
  }

  dispose(): void {
    // Nothing to clean up — one-shots manage their own lifecycle
  }
}
