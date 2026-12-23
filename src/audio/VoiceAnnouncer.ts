/**
 * Queued voice announcements — "Entering sector Alpha 2-3".
 * Ported from ZylonGameViewController.enterSector() lines 1245-1290.
 *
 * Plays a sequence of audio clips: entering_sector + quadrant + tens + ones.
 * Uses Web Audio API buffer scheduling for gapless sequential playback.
 */

import { AudioManager } from '@/audio/AudioManager';
import { volumeOf } from '@/audio/volumes';
import { GameClock } from '@/core/GameClock';
import { sectorQuadrant, sectorQuadrantNumber } from '@/galaxy/SectorGrid';

const NUMBER_NAMES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'] as const;

/** "Entering sector, gamma, zero, two" for sector 65: 1 to 32 in the quadrant as in the HUD, always with two digits */
export function sectorClips(index: number): string[] {
  const number = sectorQuadrantNumber(index + 1);
  return [
    'entering_sector',
    sectorQuadrant(index + 1),
    NUMBER_NAMES[Math.floor(number / 10)],
    NUMBER_NAMES[number % 10],
  ];
}

export class VoiceAnnouncer {
  private audioManager: AudioManager;
  private playing = false;
  private sources: AudioBufferSourceNode[] = [];
  /** Counts messages, so that the timer of one that was cut short does not end the next */
  private message = 0;
  /** Shield strength to say when the current message ends */
  private waitingStrength: number | null = null;
  /** Sector of a lost starbase to tell of then, before the strength. One is enough: raids are never that close together */
  private waitingLoss: number | null = null;
  /** The same while it is being told */
  private spokenLoss: number | null = null;

  constructor(audioManager: AudioManager, private readonly clock: GameClock) {
    this.audioManager = audioManager;
  }

  /** Is a message being spoken? */
  get speaks(): boolean {
    return this.playing;
  }

  /** Announce entry into a sector, 0 to 127 */
  announceSector(sectorNumber: number): void {
    if (!this.playing) this.playSequence(sectorClips(sectorNumber));
  }

  /** "Gamma station destroyed", for a sector from 0 to 127. It waits for the end of another message */
  announceStationLost(sectorNumber: number): void {
    if (this.playing) {
      this.waitingLoss = sectorNumber;
    } else {
      this.playSequence([`${sectorQuadrant(sectorNumber + 1)}StationDestroyed`]);
      this.spokenLoss = sectorNumber;
    }
  }

  /**
   * Announce shield status: "Shields at 40 percent", all in one clip. That of 10 also says "Warning".
   * It waits for the end of another message, and only the latest strength is said. The failure
   * matters most, so it cuts any other message short. A lost starbase that still waits, or was cut short, is told after it.
   */
  announceShields(percentage: number): void {
    if (percentage <= 0) {
      this.waitingLoss ??= this.spokenLoss;
      this.cutShort();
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
      gain.gain.value = volumeOf(name);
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
      this.spokenLoss = null;
      this.sources = [];
      this.sayWhatWaits();
    });
  }

  /** Only one message. If there is another, it goes on waiting */
  private sayWhatWaits(): void {
    const { waitingLoss, waitingStrength } = this;
    if (waitingLoss !== null) {
      this.waitingLoss = null;
      this.announceStationLost(waitingLoss);
    } else if (waitingStrength !== null) {
      this.waitingStrength = null;
      this.announceShields(waitingStrength);
    }
  }

  /** Whatever is being spoken goes on to its end, but nothing follows it */
  forgetWaiting(): void {
    this.waitingLoss = null;
    this.waitingStrength = null;
  }

  /** Fall silent, also with the clips that are still to come */
  stop(): void {
    this.cutShort();
    this.forgetWaiting();
  }

  private cutShort(): void {
    this.message += 1;
    for (const source of this.sources) source.stop();
    this.sources = [];
    this.waitingStrength = null;
    this.spokenLoss = null;
    this.playing = false;
  }

  dispose(): void {
    this.stop();
  }
}
