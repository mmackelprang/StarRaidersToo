/**
 * Torpedo sounds. iOS takes four players in turn, so that quick shots are heard together
 * (photonSoundArray in ZylonGameViewController). Here every start is a sound of its own anyway.
 */

import { AudioManager } from '@/audio/AudioManager';

export class PhotonSoundPool {
  constructor(private readonly audioManager: AudioManager) {}

  play(): void {
    this.audioManager.playOneShot('photon_sound');
  }

  /** Too many torpedoes are in flight */
  playFail(): void {
    this.audioManager.playOneShot('torpedo_fail');
  }
}
