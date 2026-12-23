/**
 * The whole screen flashes white at the end of a game. iOS: HUD.finalFlash()
 *
 * iOS flashes four times within half a second. That can cause seizures, so ours are further apart,
 * and wait if the shields have just flashed. Players who want less motion get one slow fade.
 */

import { type FlashLimit, prefersReducedMotion } from '@/ui/FlashLimit';

const ALPHA = '0.25';
const FLASHES = 4;
const WHITE_MS = 100;
/** From one flash to the next. The fourth begins later than the period of FlashLimit, so it need not wait */
const INTERVAL_MS = 420;
/** Each way */
const SLOW_FADE_MS = 900;

export class FinalFlash {
  private readonly light: HTMLDivElement;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(parentElement: HTMLElement, private readonly limit: FlashLimit) {
    this.light = document.createElement('div');
    this.light.className = 'final-flash';
    Object.assign(this.light.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      background: '#fff',
      opacity: '0',
      pointerEvents: 'none',
      zIndex: '90', // Above the map, below the end screen
    });
    parentElement.appendChild(this.light);
  }

  play(): void {
    clearTimeout(this.timer);
    if (prefersReducedMotion()) {
      this.light.style.transition = `opacity ${SLOW_FADE_MS / 1000}s ease-in-out`;
      this.flash(1, SLOW_FADE_MS);
    } else {
      this.flash(FLASHES, WHITE_MS);
    }
  }

  private flash(times: number, whiteMs: number): void {
    const wait = this.limit.begin();
    if (wait > 0) {
      this.timer = setTimeout(() => this.flash(times, whiteMs), wait);
      return;
    }
    this.light.style.opacity = ALPHA;
    this.timer = setTimeout(() => {
      this.light.style.opacity = '0';
      if (times > 1) this.timer = setTimeout(() => this.flash(times - 1, whiteMs), INTERVAL_MS - whiteMs);
    }, whiteMs);
  }

  /** Dark at once, and no more flashes */
  stop(): void {
    clearTimeout(this.timer);
    this.light.style.opacity = '0';
  }

  dispose(): void {
    this.stop();
    this.light.remove();
  }
}
