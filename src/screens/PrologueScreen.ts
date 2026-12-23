/**
 * Prologue screen — 11 typewriter messages with skip button.
 * Ported from PrologueViewController.swift.
 *
 * Displays messages at 0.037s/char, skip button appears at 2.85s.
 * After all messages, waits 3.5s then transitions to game.
 * Music plays from the start, and fades when the screen is left.
 * A click or tap anywhere, or Enter, does what SKIP does, from the first moment on.
 */

import type { AudioManager } from '@/audio/AudioManager';
import { MusicPlayer } from '@/audio/MusicPlayer';
import { onAnyPress } from '@/input/AnyPress';
import { TelemetryDisplay, PROLOGUE_CHAR_SPEED } from '@/ui/TelemetryDisplay';
import type { Screen } from '@/core/ScreenManager';

/** Skip button delay in seconds */
export const SKIP_BUTTON_DELAY = 2.85;

/** Delay after last message before transitioning (seconds) */
export const POST_MESSAGE_DELAY = 3.5;

/** How long the music takes to fade, in seconds, after SKIP and after the last message */
const SKIP_FADE = 1.5;
const END_FADE = 2.0;

interface PrologueMessage {
  text: string;
  delay: number; // seconds before starting this message
}

/** All 11 prologue messages with their delays (from iOS PrologueViewController) */
export const PROLOGUE_MESSAGES: PrologueMessage[] = [
  { text: 'Forty centons ago, they arrived...', delay: 0.75 },
  { text: 'spreading relentlessly across peaceful Zylon\nsystems like an unstoppable virus.', delay: 1.20 },
  { text: '\n\nThe STAR RAIDERS.', delay: 1.55 },
  { text: '\n\nWith warp technology, they quickly established starbases deep within Zylon space,\nconducting brutal raids which easily overwhelmed our defenses.', delay: 1.0 },
  { text: ' In just four cycles,\na single raider defeated almost our entire defense force.', delay: 1.0 },
  { text: '\n\nBut a few brave scientists managed to develop an experimental starcruiser that could\ndefeat the invaders - and finally drive them back to their distant homesystem, Sol.\n\n', delay: 1.25 },
  { text: '\n\nYou will pilot that starship.', delay: 1.5 },
  { text: '\n\nDEFEND THE EMPIRE.', delay: 0.5 },
  { text: ' DRIVE BACK THE HUMON INVADERS.', delay: 0.5 },
  { text: ' SAVE THE ZYLON RACE.\n\n\n', delay: 0.75 },
  { text: '[TRANSMISSION TERMINATED 40AFFE]', delay: 0.0 },
];

export class PrologueScreen implements Screen {
  private container: HTMLDivElement;
  private telemetry: TelemetryDisplay;
  private music: MusicPlayer;
  private skipButton: HTMLButtonElement;
  private onComplete: () => void;
  private messageIndex = 0;
  private texts: string[] = [];
  /** While the screen is shown and nobody has left it */
  private presses: AbortController | null = null;
  private skipTimer: ReturnType<typeof setTimeout> | null = null;
  private messageTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(parent: HTMLElement, onComplete: () => void, audioManager: AudioManager) {
    this.music = new MusicPlayer(audioManager);
    this.onComplete = onComplete;

    this.container = document.createElement('div');
    this.container.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;' +
      'background:#000;z-index:100;';

    // Skip button (initially hidden)
    this.skipButton = document.createElement('button');
    this.skipButton.textContent = 'SKIP >>';
    this.skipButton.style.cssText =
      'position:absolute;bottom:calc(var(--skip-edge) + var(--safe-bottom));right:calc(var(--skip-edge) + var(--safe-right));' +
      'background:transparent;border:1px solid #888;color:#888;' +
      'font-family:"Courier New",monospace;font-size:max(var(--text-min),1vw);min-height:var(--button-min);' +
      'padding:0.5vh 1.5vw;cursor:pointer;opacity:0;' +
      'transition:opacity 1s ease;pointer-events:none;z-index:110;';
    this.skipButton.addEventListener('click', () => this.skip());
    this.container.appendChild(this.skipButton);

    parent.appendChild(this.container);
    this.telemetry = new TelemetryDisplay(this.container, audioManager);
    this.container.style.display = 'none';
  }

  show(): void {
    this.container.style.display = 'block';
    this.telemetry.show();
    this.telemetry.clear();
    this.messageIndex = 0;
    this.presses = new AbortController();
    const narrow = window.matchMedia('(max-width: 800px)');
    this.breakLines(narrow.matches);
    this.telemetry.reserve(this.texts.join('')); // So that nothing moves while it is typed
    narrow.addEventListener('change', () => {
      this.breakLines(narrow.matches);
      this.telemetry.replace(this.texts.join(''));
    }, { signal: this.presses.signal });
    onAnyPress(() => this.skip(), this.presses.signal);
    this.music.play('zylonHope');

    // Show skip button after delay
    this.skipTimer = setTimeout(() => {
      this.skipButton.style.opacity = '0.85';
      this.skipButton.style.pointerEvents = 'auto';
    }, SKIP_BUTTON_DELAY * 1000);

    // Start first message
    this.scheduleNextMessage();
  }

  /** The lines of iOS are longer than the screen of a phone is wide, and would break twice. The texts keep their length */
  private breakLines(isNarrow: boolean): void {
    this.texts = PROLOGUE_MESSAGES.map(({ text }) => (isNarrow ? text.replace(/([^\n])\n([^\n])/g, '$1 $2') : text));
  }

  /** The music may still be fading */
  hide(): void {
    this.container.style.display = 'none';
    this.stop();
    this.telemetry.hide();
  }

  private scheduleNextMessage(): void {
    if (this.messageIndex >= PROLOGUE_MESSAGES.length) {
      // All messages done — wait then transition
      this.messageTimer = setTimeout(() => this.leave(END_FADE), POST_MESSAGE_DELAY * 1000);
      return;
    }

    const msg = PROLOGUE_MESSAGES[this.messageIndex];
    const text = this.texts[this.messageIndex];

    this.messageTimer = setTimeout(() => {
      this.telemetry.appendMessage(text, PROLOGUE_CHAR_SPEED, () => {
        this.messageIndex++;
        this.scheduleNextMessage();
      });
    }, msg.delay * 1000);
  }

  private skip(): void {
    this.leave(SKIP_FADE);
  }

  /** Once: a click on SKIP is also a click on the page */
  private leave(fade: number): void {
    if (!this.presses) return;
    this.stop();
    this.music.fadeOut(fade);
    this.onComplete();
  }

  private stop(): void {
    this.presses?.abort();
    this.presses = null;
    this.telemetry.abort();
    if (this.skipTimer) {
      clearTimeout(this.skipTimer);
      this.skipTimer = null;
    }
    if (this.messageTimer) {
      clearTimeout(this.messageTimer);
      this.messageTimer = null;
    }
  }

  dispose(): void {
    this.stop();
    this.telemetry.dispose();
    this.music.dispose();
    this.container.remove();
  }
}
