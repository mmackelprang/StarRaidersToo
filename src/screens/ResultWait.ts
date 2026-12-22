/**
 * The time between the end of a game and its result. iOS lets the last explosion and the flash be seen:
 * boomAndLose(), justWin(). Whoever has seen enough clicks or presses Enter.
 */

import { onAnyPress } from '@/input/AnyPress';

const SECONDS_UNTIL_RESULT = 2;
/** At the end the player may still be tapping FIRE or the joystick */
export const GUARD_SECONDS = 0.5;

/** Calls `showResult` once, and before it `onSkip` if the player did not wait. Returns how to give up */
export function waitForResult(showResult: () => void, onSkip: () => void): () => void {
  const listeners = new AbortController();
  const end = () => {
    clearTimeout(timer);
    listeners.abort();
  };
  const timer = setTimeout(() => {
    end();
    showResult();
  }, SECONDS_UNTIL_RESULT * 1000);
  onAnyPress(() => {
    end();
    onSkip();
    showResult();
  }, listeners.signal, GUARD_SECONDS);
  return end;
}
