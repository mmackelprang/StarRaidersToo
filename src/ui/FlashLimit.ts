/**
 * More than three flashes in one second can cause seizures. Everything that flashes the whole screen
 * asks here first, because the limit is for all of it together.
 */

const MOST = 3;
const PERIOD_MS = 1000;

/** For players who ask their system for less motion */
export const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export class FlashLimit {
  /** When the last flashes began, oldest first */
  private begun: number[] = [];

  /** Ask right before a flash. Returns 0 if it may begin, and counts it, or the milliseconds until one may */
  begin(): number {
    const now = performance.now();
    this.begun = this.begun.filter((time) => now - time <= PERIOD_MS);
    if (this.begun.length >= MOST) return Math.floor(PERIOD_MS - (now - this.begun[0])) + 1;
    this.begun.push(now);
    return 0;
  }
}
