/**
 * Typewriter text display with cursor blink.
 * Ported from TelemetryPlayer.swift.
 *
 * Writes text character-by-character at configurable speed, with a rattle,
 * then blinks a cursor when the message is complete.
 */

import type { AudioManager } from '@/audio/AudioManager';
import { TelemetryAudio } from '@/audio/TelemetryAudio';

/** Default speeds matching iOS (seconds per character) */
export const PROLOGUE_CHAR_SPEED = 0.037;
export const GAME_OVER_CHAR_SPEED = 0.05;
export const DEFAULT_CHAR_SPEED = 0.097;
export const CURSOR_BLINK_SPEED = 0.12;

/** Where the text appears: in the middle of the screen, or as a line of the ship's computer below the view */
type Place = 'middle' | 'lowerThird';

const PLACES: Record<Place, { container: string; text: string }> = {
  middle: {
    container: 'top:0;left:0;width:100%;height:100%;align-items:center;justify-content:center;z-index:80;',
    text: 'font-size:1.2vw;max-width:80%;',
  },
  // Left-aligned, so that the text does not move while it is typed, and where layout.css finds room. Under the map and the help
  lowerThird: {
    container: 'top:var(--message-top);left:calc(var(--message-left) + var(--safe-left));' +
      'right:calc(var(--message-right) + var(--safe-right));align-items:flex-start;justify-content:flex-start;z-index:21;',
    text: 'font-size:16px;margin:0;',
  },
};

export class TelemetryDisplay {
  /** Letters and cursor stand still. AudioManager does the same with the sound */
  paused = false;
  private container: HTMLElement;
  private sound: TelemetryAudio;
  private textElement: HTMLPreElement;
  private charTimer: ReturnType<typeof setInterval> | null = null;
  private blinkTimer: ReturnType<typeof setInterval> | null = null;
  private currentMessage = '';
  private currentIndex = 0;
  private cursorVisible = false;
  private _isWriting = false;
  private onComplete: (() => void) | null = null;

  constructor(parent: HTMLElement, audioManager: AudioManager, place: Place = 'middle') {
    this.sound = new TelemetryAudio(audioManager);
    this.container = document.createElement('div');
    this.container.style.cssText =
      `position:absolute;display:flex;pointer-events:none;${PLACES[place].container}`;

    this.textElement = document.createElement('pre');
    if (place === 'lowerThird') this.textElement.className = 'message-text';
    this.textElement.style.cssText =
      'color:#0f0;font-family:"Courier New",monospace;' +
      'white-space:pre-wrap;text-align:left;line-height:1.5;' +
      `text-shadow:0 0 4px #0f0;${PLACES[place].text}`;

    this.container.appendChild(this.textElement);
    parent.appendChild(this.container);
    this.container.style.display = 'none';
  }

  /** Write a message character by character, in place of what is there */
  writeMessage(message: string, speed?: number, onComplete?: () => void): void {
    this.clear();
    this.appendMessage(message, speed, onComplete);
  }

  /** Append text to existing content, then write character by character */
  appendMessage(
    message: string,
    speed = DEFAULT_CHAR_SPEED,
    onComplete?: () => void,
  ): void {
    this.stopTimers();
    this.currentMessage = message;
    this.currentIndex = 0;
    this._isWriting = true;
    this.sound.start();
    this.onComplete = onComplete ?? null;

    this.charTimer = setInterval(() => {
      if (this.paused) return;
      if (this.currentIndex < this.currentMessage.length) {
        this.textElement.textContent += this.currentMessage[this.currentIndex];
        this.currentIndex++;
      } else {
        this.finishWriting();
      }
    }, speed * 1000);
  }

  private finishWriting(): void {
    this.sound.stop();
    if (this.charTimer) {
      clearInterval(this.charTimer);
      this.charTimer = null;
    }
    this._isWriting = false;

    // Start cursor blink
    this.blinkTimer = setInterval(() => {
      if (this.paused) return;
      if (this.cursorVisible) {
        const text = this.textElement.textContent ?? '';
        if (text.endsWith('_')) {
          this.textElement.textContent = text.slice(0, -1);
        }
        this.cursorVisible = false;
      } else {
        this.textElement.textContent += '_';
        this.cursorVisible = true;
      }
    }, CURSOR_BLINK_SPEED * 1000);

    if (this.onComplete) {
      this.onComplete();
    }
  }

  /** Stop all writing and blinking, and the sound */
  abort(): void {
    this.stopTimers();
    this._isWriting = false;
  }

  /** Clear all text */
  clear(): void {
    this.textElement.textContent = '';
    this.cursorVisible = false;
  }

  show(): void {
    this.container.style.display = 'flex';
  }

  hide(): void {
    this.container.style.display = 'none';
  }

  /** Out of sight for a while, whatever show() and hide() do */
  set covered(covered: boolean) {
    this.container.style.visibility = covered ? 'hidden' : '';
  }

  get isWriting(): boolean {
    return this._isWriting;
  }

  private stopTimers(): void {
    this.sound.stop();
    if (this.charTimer) {
      clearInterval(this.charTimer);
      this.charTimer = null;
    }
    if (this.blinkTimer) {
      clearInterval(this.blinkTimer);
      this.blinkTimer = null;
    }
    // Remove trailing cursor
    if (this.cursorVisible) {
      const text = this.textElement.textContent ?? '';
      if (text.endsWith('_')) {
        this.textElement.textContent = text.slice(0, -1);
      }
      this.cursorVisible = false;
    }
  }

  dispose(): void {
    this.stopTimers();
    this.container.remove();
  }
}
