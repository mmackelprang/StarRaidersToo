/**
 * Alert system — blinking text with a sound.
 * iOS: activateAlert(), alert() and deactivateAlert() in HUD.swift
 *
 * Every second the text goes or comes back. `alert` plays once, the first time it comes back. On iOS it goes on
 * every 2 seconds until the end, and the owner does not want that. The seconds are those of the game, so a pause stops both.
 */

import { AudioManager } from '@/audio/AudioManager';
import { volumeOf } from '@/audio/volumes';
import { GameClock } from '@/core/GameClock';

const STEPS_PER_CHANGE = Math.round(1 / GameClock.STEP);
/** Of its usual volume, while the voice speaks. On iOS no voice says that the shields failed */
const VOLUME_BEHIND_VOICE = 0.3;

export class AlertSystem {
  private container: HTMLDivElement;
  private alertText: HTMLSpanElement;
  private sound: AudioBufferSourceNode | null = null;
  private active = false;
  /** Steps since the alert began */
  private steps = 0;

  constructor(
    parentElement: HTMLElement,
    private readonly audioManager: AudioManager,
    private readonly voiceSpeaks: () => boolean,
  ) {
    this.container = document.createElement('div');
    Object.assign(this.container.style, {
      position: 'absolute',
      top: 'calc(20px + var(--safe-top))',
      whiteSpace: 'nowrap',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: '30',
      pointerEvents: 'none',
    });

    this.alertText = document.createElement('span');
    this.alertText.className = 'alert-text';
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

  /** Show a text that blinks, with one sound at its first return */
  activateAlert(message: string): void {
    this.active = true;
    this.steps = 0;
    this.alertText.textContent = message;
    this.alertText.style.visibility = 'visible';
  }

  /** Call it in every step of the game */
  update(): void {
    if (!this.active) return;
    this.steps += 1;
    if (this.steps % STEPS_PER_CHANGE !== 0) return;

    const changes = this.steps / STEPS_PER_CHANGE;
    this.alertText.style.visibility = changes % 2 === 0 ? 'visible' : 'hidden';
    if (changes === 2) this.playSound();
  }

  private playSound(): void {
    const volume = volumeOf('alert') * (this.voiceSpeaks() ? VOLUME_BEHIND_VOICE : 1);
    this.sound = this.audioManager.playSound('alert', false, volume);
  }

  deactivateAlert(): void {
    this.active = false;
    this.alertText.textContent = '';
    this.alertText.style.visibility = 'visible';
    this.sound?.stop();
    this.sound = null;
  }

  dispose(): void {
    this.deactivateAlert();
    this.container.remove();
  }
}
