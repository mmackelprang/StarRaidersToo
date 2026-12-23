/**
 * Background music of one screen: "dreadnaught" in the menu, "zylonHope" in the prologue.
 * iOS: setupMusicAudioPlayer(). A track plays once and does not start again when it ends.
 *
 * Each screen has its own player, so the music of one fades while that of the next begins.
 */

import { AudioManager, type PlayingSound } from '@/audio/AudioManager';

export class MusicPlayer {
  private playing: PlayingSound | null = null;
  /** The track that plays, or will as soon as it can */
  private track: string | null = null;
  private fadeTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly audioManager: AudioManager) {}

  /** Play a track as soon as it is loaded and the browser allows sound */
  play(track: string): void {
    if (track === this.track) return;
    this.stop();
    this.track = track;
    void this.audioManager.whenLoaded(track).then(() => {
      if (this.track === track) this.playing ??= this.audioManager.startSound(track);
    });
  }

  /** Fade out, then stop. Music that did not start yet never will */
  fadeOut(seconds = 1.5): void {
    if (!this.playing) {
      this.stop();
      return;
    }
    this.track = null;
    this.audioManager.fade(this.playing.gain, 0, seconds);
    clearTimeout(this.fadeTimer);
    this.fadeTimer = setTimeout(() => this.stop(), seconds * 1000);
  }

  stop(): void {
    clearTimeout(this.fadeTimer);
    this.playing?.source.stop();
    this.playing?.source.disconnect();
    this.playing = null;
    this.track = null;
  }

  dispose(): void {
    this.stop();
  }
}
