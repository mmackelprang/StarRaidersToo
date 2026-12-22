/**
 * Queued voice announcements — "Entering sector Alpha 2-3".
 * Ported from ZylonGameViewController.enterSector() lines 1245-1290.
 *
 * Plays a sequence of audio clips: entering_sector + quadrant + tens + ones.
 * Uses Web Audio API buffer scheduling for gapless sequential playback.
 */

import { AudioManager } from '@/audio/AudioManager';
import { GameClock } from '@/core/GameClock';

const QUADRANT_NAMES = ['alpha', 'beta', 'gamma', 'delta'] as const;
const NUMBER_NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'] as const;

export class VoiceAnnouncer {
  private audioManager: AudioManager;
  private playing = false;
  private sources: AudioBufferSourceNode[] = [];
  /** Counts messages, so that the timer of one that was cut short does not end the next */
  private message = 0;
  /** Shield strength to say when the current message ends */
  private waitingStrength: number | null = null;

  constructor(audioManager: AudioManager, private readonly clock: GameClock) {
    this.audioManager = audioManager;
  }

  /**
   * Announce entry into a sector: "Entering sector [quadrant] [tens] [ones]"
   * Sector number 0-127, quadrant derived from sector / 32.
   */
  announceSector(sectorNumber: number): void {
    if (this.playing) return;

    const quadrantIndex = Math.floor(sectorNumber / 32);
    const localSector = sectorNumber % 32;
    const tens = Math.floor(localSector / 10);
    const ones = localSector % 10;

    const clips: string[] = ['entering_sector', QUADRANT_NAMES[quadrantIndex]];

    if (localSector >= 10) {
      clips.push(NUMBER_NAMES[tens]);
    }
    clips.push(NUMBER_NAMES[ones]);

    this.playSequence(clips);
  }

  /**
   * Announce shield status: "Shields [percentage] percent", all in one clip.
   * It waits for the end of another message, and only the latest strength is said. The failure
   * matters most, so it cuts any other message short.
   */
  announceShields(percentage: number): void {
    if (percentage <= 0) {
      this.stop();
      this.playSequence(['ShieldsFailure']);
    } else if (this.playing) {
      this.waitingStrength = percentage;
    } else {
      // Tens only, rounded down so that the voice never says more than the HUD shows
      const rounded = Math.floor(percentage / 10) * 10;
      const clamped = Math.max(10, Math.min(100, rounded));
      this.playSequence([`Shields${clamped}`]);
    }
  }

  /** Play a sequence of named audio clips back-to-back */
  private playSequence(clipNames: string[]): void {
    this.playing = true;

    const ctx = this.audioManager.getContext();
    let startTime = ctx.currentTime;

    for (const name of clipNames) {
      const buffer = this.audioManager.getBuffer(name);
      if (!buffer) continue;

      const source = ctx.createBufferSource();
      source.buffer = buffer;

      const gain = ctx.createGain();
      gain.gain.value = 1.0;
      source.connect(gain);
      gain.connect(this.audioManager.getMasterGain());

      source.start(startTime);
      this.sources.push(source);
      startTime += buffer.duration;
    }

    // Mark as done after estimated total duration. In game time, because a pause stops the sound too
    const totalDuration = startTime - ctx.currentTime;
    const message = ++this.message;
    this.clock.after(Math.max(totalDuration, 0.5), () => {
      if (message !== this.message) return;
      this.playing = false;
      this.sources = [];
      const strength = this.waitingStrength;
      this.waitingStrength = null;
      if (strength !== null) this.announceShields(strength);
    });
  }

  /** Fall silent, also with the clips that are still to come */
  private stop(): void {
    this.message += 1;
    for (const source of this.sources) source.stop();
    this.sources = [];
    this.waitingStrength = null;
    this.playing = false;
  }

  dispose(): void {
    this.stop();
  }
}
