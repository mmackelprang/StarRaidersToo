/** "Press anything to go on": a click or a tap anywhere on the page, or Enter */

const ENTER = ['Enter', 'NumpadEnter'];
/** The press that brings a player back to the tab is not meant for the game */
const GUARD_AFTER_RETURN = 0.5;

/**
 * Calls `act` for each press, until the signal ends it. A press counts only if it began after this call and after the
 * guard time. The repeats of a held key do not count, nor does a finger that scrolls.
 */
export function onAnyPress(act: () => void, signal: AbortSignal, guardSeconds = 0): void {
  let openFrom = 0;
  /** The mouse button or finger that is down now counts, if a click comes of it */
  let isPressed = false;
  const guard = (seconds: number) => {
    openFrom = Math.max(openFrom, performance.now() + seconds * 1000);
    isPressed = false;
  };
  const isOpen = () => !document.hidden && performance.now() >= openFrom;
  guard(guardSeconds);

  // Before any element gets them, because some keep them for themselves
  const options = { signal, capture: true };
  window.addEventListener('pointerdown', () => { isPressed = isOpen(); }, options);
  window.addEventListener('pointercancel', () => { isPressed = false; }, options); // It scrolls
  window.addEventListener('click', () => {
    const counts = isPressed;
    isPressed = false;
    if (counts) act();
  }, options);
  window.addEventListener('keydown', (e) => {
    isPressed = false; // Or the click that Space makes of a button would count, after a finger that made none
    if (!ENTER.includes(e.code)) return;
    e.preventDefault(); // Or it would also press the button that has the focus
    if (!e.repeat && isOpen()) act();
  }, options);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) guard(GUARD_AFTER_RETURN); }, { signal });
}
