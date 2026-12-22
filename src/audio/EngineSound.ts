/**
 * Ship engine hum — loops as long as the game, and fades when the ship stops or flies on.
 * iOS: playEngineSound() and setSpeed(). It is not louder at a higher speed.
 */

import { AudioManager, type PlayingSound } from '@/audio/AudioManager';
import { volumeOf } from '@/audio/volumes';

const FADE_SECONDS = 1;

export class EngineSound {
  private hum: PlayingSound | null = null;
  private audible = true;

  constructor(private readonly audioManager: AudioManager) {}

  start(): void {
    this.hum ??= this.audioManager.startSound('ship_hum', true);
  }

  /** Call it as often as you like: only from and to 0 something happens */
  setSpeed(speed: number): void {
    this.setAudible(speed > 0);
  }

  /** The ship is gone, or the game is over */
  stop(): void {
    this.setAudible(false);
  }

  private setAudible(audible: boolean): void {
    if (!this.hum || audible === this.audible) return;
    this.audible = audible;
    this.audioManager.fade(this.hum.gain, audible ? volumeOf('ship_hum') : 0, FADE_SECONDS);
  }

  dispose(): void {
    this.hum?.source.stop();
    this.hum?.source.disconnect();
    this.hum = null;
  }
}
