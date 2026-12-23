/**
 * Typewriter text display with cursor blink.
 * Ported from TelemetryPlayer.swift.
 *
 * Writes text character-by-character at configurable speed, with a rattle,
 * then blinks a cursor when the message is complete.
 *
 * The space of the finished text is kept from the start, so no letter moves once it is there. How far the text is
 * depends on the time that has passed, not on the number of frames, and each letter fades in: nobody sees that
 * some letters come after two frames and others after three.
 */

import type { AudioManager } from '@/audio/AudioManager';
import { TelemetryAudio } from '@/audio/TelemetryAudio';
import { prefersReducedMotion } from '@/ui/FlashLimit';

/** Default speeds matching iOS (seconds per character) */
export const PROLOGUE_CHAR_SPEED = 0.037;
export const GAME_OVER_CHAR_SPEED = 0.05;
export const DEFAULT_CHAR_SPEED = 0.097;
export const CURSOR_BLINK_SPEED = 0.12;

/** Seconds until a new letter is solid */
const FADE_SECONDS = 0.1;
/** At the highest speed, that of the prologue */
const MOST_FADING = Math.ceil(FADE_SECONDS / PROLOGUE_CHAR_SPEED);
/** After more seconds than this without a frame, as in a hidden tab, the text goes on where it was */
const LONGEST_FRAME = 0.1;
/** Fractions of a second add up to almost, but not exactly, a whole letter */
const ROUNDING = 1e-6;

/** The end of a text that scrolls counts as seen from so many pixels away */
const NEAR_END = 8;

/** Where the text appears: in the middle of the screen, or as a line of the ship's computer below the view */
type Place = 'middle' | 'lowerThird';

const PLACES: Record<Place, { container: string; text: string }> = {
  middle: {
    container: 'top:calc(var(--story-top) + var(--safe-top));bottom:calc(var(--story-bottom) + var(--safe-bottom));' +
      'left:calc(var(--screen-side) + var(--safe-left));right:calc(var(--screen-side) + var(--safe-right));z-index:80;' +
      'pointer-events:auto;overflow:hidden auto;touch-action:pan-y;',
    // These margins keep it in the middle, and unlike align-items they let a text that is too long begin at the top
    text: 'font-size:max(var(--text-min),1.2vw);max-width:var(--story-width);margin:auto;' +
      'overflow:hidden;overflow:visible clip;', // The second one leaves the glow, but not every browser knows it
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
  /** The text in its order: letters that can be read, those that still fade in, the cursor, and the space for the rest */
  private solid: Text;
  private fading: HTMLSpanElement[] = [];
  private cursor: HTMLSpanElement;
  private ahead: HTMLSpanElement;
  private frame: number | null = null;
  private lastFrame = 0;
  private blinkTimer: ReturnType<typeof setInterval> | null = null;
  /** Earlier messages, the one that is typed now, and what has its space reserved after it */
  private before = '';
  private message = '';
  private later = '';
  /** Seconds since the message began, and for each of its letters */
  private elapsed = 0;
  private speed = DEFAULT_CHAR_SPEED;
  private fadeSeconds = FADE_SECONDS;
  private _isWriting = false;
  /** A text that is too long for the screen moves up while it grows. Not while the player reads what was before */
  private following = true;
  /** Height of the text and of its window when it last moved up */
  private followedAt = '';
  private onComplete: (() => void) | null = null;

  constructor(parent: HTMLElement, audioManager: AudioManager, private readonly place: Place = 'middle') {
    this.sound = new TelemetryAudio(audioManager);
    this.container = document.createElement('div');
    this.container.style.cssText =
      `position:absolute;display:flex;pointer-events:none;${PLACES[place].container}`;

    this.textElement = document.createElement('pre');
    this.textElement.className = place === 'lowerThird' ? 'message-text' : 'telemetry-text';
    this.textElement.style.cssText =
      'position:relative;color:#0f0;font-family:"Courier New",monospace;' +
      'white-space:pre-wrap;text-align:left;line-height:1.5;padding-right:1ch;' + // For the cursor
      // Letters as wide as whole pixels. Otherwise some move by one when they are drawn together with those before them
      'letter-spacing:calc(round(1ch, 1px) - 1ch);' +
      `text-shadow:0 0 4px currentcolor;${PLACES[place].text}`;

    this.solid = document.createTextNode('');
    this.textElement.appendChild(this.solid);
    for (let i = 0; i < MOST_FADING; i++) {
      this.fading.push(document.createElement('span'));
      this.textElement.appendChild(this.fading[i]);
    }
    // It takes no space, or the text after it would move when it blinks
    this.cursor = document.createElement('span');
    this.cursor.textContent = '_';
    this.cursor.style.cssText = 'position:absolute;';
    this.cursor.style.display = 'none';
    this.textElement.appendChild(this.cursor);
    this.ahead = document.createElement('span');
    this.ahead.className = 'text-ahead'; // layout.css
    this.textElement.appendChild(this.ahead);

    this.container.addEventListener('scroll', () => {
      const { scrollTop, clientHeight, scrollHeight } = this.container;
      this.following = scrollTop + clientHeight >= scrollHeight - NEAR_END;
    });

    this.container.appendChild(this.textElement);
    parent.appendChild(this.container);
    this.container.style.display = 'none';
  }

  /** Write a message character by character, in place of what is there */
  writeMessage(message: string, speed?: number, onComplete?: () => void): void {
    this.clear();
    this.appendMessage(message, speed, onComplete);
  }

  /** Keep the space of all that will be typed. The messages that make up this text follow with appendMessage() */
  reserve(text: string): void {
    this.later = text;
    this.draw();
  }

  /** Everything there is, typed or not, becomes this text of the same length, as when other lines fit a turned screen */
  replace(text: string): void {
    const typed = this.before.length;
    const end = typed + this.message.length;
    [this.before, this.message, this.later] = [text.slice(0, typed), text.slice(typed, end), text.slice(end)];
    this.draw();
  }

  /** Append text to existing content, then write character by character */
  appendMessage(
    message: string,
    speed = DEFAULT_CHAR_SPEED,
    onComplete?: () => void,
  ): void {
    this.abort();
    this.before += this.message.slice(0, this.letters); // It may have been interrupted
    this.message = message;
    this.later = this.later.startsWith(message) ? this.later.slice(message.length) : '';
    this.elapsed = 0;
    this.speed = speed;
    this.fadeSeconds = prefersReducedMotion() ? 0 : FADE_SECONDS;
    this._isWriting = true;
    this.sound.start();
    this.onComplete = onComplete ?? null;
    this.draw();
    this.lastFrame = performance.now();
    this.frame = requestAnimationFrame((time) => this.onFrame(time));
  }

  /** The rest of the message is there at once */
  complete(): void {
    if (!this._isWriting) return;
    this.elapsed = (this.message.length + 1) * this.speed + this.fadeSeconds;
    this.draw();
    this.finishWriting();
  }

  private onFrame(time: number): void {
    const passed = Math.max(0, Math.min(LONGEST_FRAME, (time - this.lastFrame) / 1000));
    this.lastFrame = time;
    if (!this.paused) {
      this.elapsed += passed;
      this.draw();
    }
    const end = (this.message.length + 1) * this.speed;
    const isDone = this.elapsed >= end;
    this.frame = isDone && this.fadingLetters === 0 ? null : requestAnimationFrame((t) => this.onFrame(t));
    if (isDone && this._isWriting) this.finishWriting();
  }

  /** How many letters of the message have come. The first one comes after the time of one letter */
  private get letters(): number {
    return Math.min(this.message.length, Math.floor(this.elapsed / this.speed + ROUNDING));
  }

  private ageOf(letter: number): number {
    return this.elapsed - (letter + 1) * this.speed;
  }

  private get fadingLetters(): number {
    const { letters } = this;
    let count = 0;
    while (count < Math.min(letters, MOST_FADING) && this.ageOf(letters - 1 - count) < this.fadeSeconds) count++;
    return count;
  }

  /** Show the text as far as it is typed */
  private draw(): void {
    const { letters } = this;
    const firstFading = letters - this.fadingLetters;
    const solid = this.before + this.message.slice(0, firstFading);
    if (this.solid.textContent !== solid) this.solid.textContent = solid;
    this.fading.forEach((span, i) => {
      const letter = firstFading + i;
      span.textContent = letter < letters ? this.message[letter] : '';
      span.style.color = letter < letters ? `rgb(0 255 0 / ${Math.max(0, this.ageOf(letter) / this.fadeSeconds).toFixed(3)})` : '';
    });
    this.ahead.setAttribute('data-text', this.message.slice(letters) + this.later);
    this.follow();
  }

  /** The last letter stays in view. What is still to come cannot be scrolled to */
  private follow(): void {
    if (this.place !== 'middle') return;
    const [line] = this.ahead.getClientRects();
    if (!line) return; // Not shown
    // Half a line more, because the rectangle is that of the letters
    const end = Math.ceil(line.bottom - this.textElement.getBoundingClientRect().top + line.height / 2);
    this.textElement.style.maxHeight = `max(100%, ${end}px)`;
    const { scrollHeight, clientHeight } = this.container;
    const heights = `${scrollHeight} ${clientHeight}`;
    if (heights === this.followedAt) return; // Or it would hold on to the text while a finger begins to scroll
    this.followedAt = heights;
    if (this.following) this.container.scrollTop = scrollHeight;
  }

  private finishWriting(): void {
    this.sound.stop();
    this._isWriting = false;

    // Start cursor blink
    this.blinkTimer = setInterval(() => {
      if (this.paused) return;
      this.cursor.style.display = this.cursor.style.display === 'none' ? '' : 'none';
      this.follow(); // The screen may have been turned
    }, CURSOR_BLINK_SPEED * 1000);

    if (this.onComplete) {
      this.onComplete();
    }
  }

  /** Stop all writing and blinking, and the sound. What was typed stays */
  abort(): void {
    this.sound.stop();
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.frame = null;
    if (this.blinkTimer) clearInterval(this.blinkTimer);
    this.blinkTimer = null;
    this.cursor.style.display = 'none';
    this._isWriting = false;
    this.fadeSeconds = 0; // Those that were fading are there now
    this.draw();
  }

  /** Clear all text */
  clear(): void {
    this.before = this.message = this.later = '';
    this.following = true;
    this.followedAt = '';
    this.abort();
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

  dispose(): void {
    this.abort();
    this.container.remove();
  }
}
