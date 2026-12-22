/**
 * Alert system — blinking text and alternating alarm tones.
 * Ported from HUD.swift alert logic.
 *
 * Alert alarm: 486Hz and 334Hz alternating every 1 second, 7 repeats total.
 * Alert text blinks at 1-second intervals. The seconds are those of the game, so a pause stops both.
 */

import { AudioManager } from '@/audio/AudioManager';
import { ToneGenerator } from '@/audio/ToneGenerator';
import { GameClock } from '@/core/GameClock';

const HIGH_TONE = 486;
const LOW_TONE = 334;
const STEPS_PER_CHANGE = Math.round(1 / GameClock.STEP);
const MAX_ALARM_REPEATS = 7;

export class AlertSystem {
  private container: HTMLDivElement;
  private alertText: HTMLSpanElement;
  private toneGenerator: ToneGenerator;
  private active = false;
  /** Steps since the alert began */
  private steps = 0;

  constructor(parentElement: HTMLElement, audioManager: AudioManager) {
    this.toneGenerator = new ToneGenerator(audioManager);

    this.container = document.createElement('div');
    Object.assign(this.container.style, {
      position: 'absolute',
      top: '20px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '30',
      pointerEvents: 'none',
    });

    this.alertText = document.createElement('span');
    Object.assign(this.alertText.style, {
      fontFamily: 'monospace',
      fontSize: '16px',
      color: '#0f0',
      textShadow: '0 0 8px #0f0',
    });
    this.alertText.textContent = '';

    this.container.appendChild(this.alertText);
    parentElement.appendChild(this.container);
  }

  /**
   * Activate alert with blinking text and alarm tones.
   * Ported from HUD.swift activateAlert() / soundSectorAlarm().
   */
  activateAlert(message: string): void {
    this.active = true;
    this.steps = 0;
    this.alertText.textContent = message;
    this.alertText.style.visibility = 'visible';
    this.toneGenerator.frequency = HIGH_TONE;
    this.toneGenerator.play();
  }

  /** Call it in every step of the game */
  update(): void {
    if (!this.active) return;
    this.steps += 1;
    if (this.steps % STEPS_PER_CHANGE !== 0) return;

    const changes = this.steps / STEPS_PER_CHANGE;
    const even = changes % 2 === 0;
    this.alertText.style.visibility = even ? 'visible' : 'hidden';
    if (changes < MAX_ALARM_REPEATS) this.toneGenerator.frequency = even ? HIGH_TONE : LOW_TONE;
    else this.toneGenerator.stop();
  }

  deactivateAlert(): void {
    this.active = false;
    this.alertText.textContent = '';
    this.alertText.style.visibility = 'visible';
    this.toneGenerator.stop();
  }

  /** Update status text without alert (non-blinking) */
  setStatusText(text: string): void {
    if (this.active) return; // Don't overwrite active alert
    this.alertText.textContent = text;
    this.alertText.style.visibility = 'visible';
  }

  dispose(): void {
    this.deactivateAlert();
    this.toneGenerator.dispose();
    this.container.remove();
  }
}

/** Alert tone constants for testing */
export { HIGH_TONE, LOW_TONE, MAX_ALARM_REPEATS };
