/**
 * Ship engine hum — loops as long as the game, and fades when the ship stops or flies on.
 * iOS: playEngineSound() and setSpeed(). It is not louder at a higher speed.
 */

import { AudioManager, type PlayingSound } from '@/audio/AudioManager';
import { volumeOf } from '@/audio/volumes';

const HUM = 'ship_hum';
const FADE_SECONDS = 1;

export class EngineSound {
  private hum: PlayingSound | null = null;
  private audible = true;
  /** Between start() and stop() or dispose() */
  private isOn = false;

  constructor(private readonly audioManager: AudioManager) {}

  /** The game does not wait forever for the file. If it comes later, the hum starts then */
  start(): void {
    this.isOn = true;
    this.begin();
    if (!this.hum) void this.audioManager.whenLoaded(HUM).then(() => this.begin());
  }

  private begin(): void {
    if (!this.isOn) return;
    this.hum ??= this.audioManager.startSound(HUM, true, this.audible ? volumeOf(HUM) : 0);
  }

  /** Call it as often as you like: only from and to 0 something happens */
  setSpeed(speed: number): void {
    this.setAudible(this.isOn && speed > 0);
  }

  /** The ship is gone, or the game is over */
  stop(): void {
    this.isOn = false;
    this.setAudible(false);
  }

  private setAudible(audible: boolean): void {
    if (audible === this.audible) return;
    this.audible = audible;
    if (this.hum) this.audioManager.fade(this.hum.gain, audible ? volumeOf(HUM) : 0, FADE_SECONDS);
  }

  dispose(): void {
    this.isOn = false;
    this.hum?.source.stop();
    this.hum?.source.disconnect();
    this.hum = null;
  }
}
