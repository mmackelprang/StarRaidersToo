/**
 * The time of the game. It goes on in steps of 1/60 s, as iOS draws, however often the screen is
 * drawn, and stands still during a pause. Everything that follows the rules of the game counts
 * these steps and never asks the browser for the time.
 */

/** 'sector' is for what must not happen any more once the ship has left or the starbase is gone */
type TimerScope = 'game' | 'sector';

interface Timer {
  /** The step after which it fires */
  due: number;
  fn: () => void;
  scope: TimerScope;
}

const STEPS_PER_SECOND = 60;
/** After a longer gap, as behind a hidden tab, the game goes on where it was instead of catching up */
const MAX_STEPS_AT_ONCE = 5;
/** 120 times 1/120 s must be 60 steps, although such fractions are never exact */
const ROUNDING = 1e-6;

export class GameClock {
  static readonly STEP = 1 / STEPS_PER_SECOND;

  paused = false;
  private stepsPlayed = 0;
  /** Part of a step that has passed already */
  private waiting = 0;
  /** In the order they fire */
  private timers: Timer[] = [];

  /** Steps played since the start */
  get steps(): number {
    return this.stepsPlayed;
  }

  /** Feed real seconds. Calls onStep once per full 1/60 s, at most 5 times */
  advance(realSeconds: number, onStep: () => void): void {
    if (this.paused) return;
    this.waiting += realSeconds * STEPS_PER_SECOND;
    const full = Math.floor(this.waiting + ROUNDING);
    this.waiting = full > MAX_STEPS_AT_ONCE ? 0 : this.waiting - full;

    for (let i = 0; i < Math.min(full, MAX_STEPS_AT_ONCE); i++) {
      this.stepsPlayed += 1;
      onStep();
      this.fireTimers();
    }
  }

  /** Run fn after some seconds of game time. 'sector' timers die with cancelSector() */
  after(seconds: number, fn: () => void, scope: TimerScope = 'game'): void {
    const due = this.stepsPlayed + Math.max(1, Math.round(seconds * STEPS_PER_SECOND));
    this.timers.push({ due, fn, scope });
    this.timers.sort((a, b) => a.due - b.due);
  }

  cancelSector(): void {
    this.timers = this.timers.filter(({ scope }) => scope !== 'sector');
  }

  /** One by one, because each may start or cancel others */
  private fireTimers(): void {
    while (this.timers.length > 0 && this.timers[0].due <= this.stepsPlayed) this.timers.shift()!.fn();
  }
}
