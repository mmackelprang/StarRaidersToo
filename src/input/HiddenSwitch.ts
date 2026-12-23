/**
 * The two ways to switch god mode on and off, see Game.toggleGodMode(): the word ZYLON on the keyboard, or quick taps on
 * the scanner. Players are not told.
 *
 * No letter of the word has another use in the game, and nothing is kept from the other keys. Who presses one of them
 * notices nothing. The seconds are real ones, because it works during a pause too.
 */

const WORD = 'ZYLON';
const TAPS = 5;
/** From the first letter or tap to the last */
const WITHIN_MS = 3000;

/** Held to write capitals. They do not interrupt the word, but every other key does */
const SHIFT = ['ShiftLeft', 'ShiftRight', 'CapsLock'];

export function onHiddenWord(act: () => void, signal: AbortSignal): void {
  let letters = 0;
  let begun = 0;
  window.addEventListener('keydown', (e) => {
    if (e.repeat || SHIFT.includes(e.code)) return;
    // By what is written on the key, which is not everywhere in the same place. An active IME does not tell that
    const isNow = (letter: string) => !e.ctrlKey && !e.altKey && !e.metaKey
      && (e.key?.toUpperCase() === letter || e.code === `Key${letter}`);
    const now = performance.now();
    if (letters > 0 && now - begun <= WITHIN_MS && isNow(WORD[letters])) letters += 1;
    else if (isNow(WORD[0])) [letters, begun] = [1, now];
    else letters = 0;
    if (letters < WORD.length) return;
    letters = 0;
    act();
  }, { signal });
}

/** Only of fingers: a mouse has a keyboard beside it */
export function onHiddenTaps(element: HTMLElement, act: () => void, signal: AbortSignal): void {
  let taps: number[] = [];
  element.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    const now = performance.now();
    taps = [...taps.filter((time) => now - time <= WITHIN_MS), now];
    if (taps.length < TAPS) return;
    taps = [];
    act();
  }, { signal });
  // Or the browser makes a click of the touch
  element.addEventListener('touchstart', (e) => e.preventDefault(), { signal, passive: false });
}
