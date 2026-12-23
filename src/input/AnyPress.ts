/** "Press anything to go on": a click or a tap anywhere on the page, or Enter */

import { isShortcut } from '@/input/Modifiers';

const ENTER = ['Enter', 'NumpadEnter'];
/** The press that brings a player back to the tab is not meant for the game */
const GUARD_AFTER_RETURN = 0.5;

/**
 * Calls `act` for each press, until the signal ends it. A press counts only if it began after this call and after the
 * guard time. The repeats of a held key do not count, nor does a finger that scrolls.
 */
export function onAnyPress(act: () => void, signal: AbortSignal, guardSeconds = 0): void {
  let openFrom = 0;
  /** The mouse or the fingers that are down now and count, if a click comes of them */
  const pressed = new Set<number>();
  const guard = (seconds: number) => {
    openFrom = Math.max(openFrom, performance.now() + seconds * 1000);
    pressed.clear();
  };
  const isOpen = () => !document.hidden && performance.now() >= openFrom;
  guard(guardSeconds);

  // Before any element gets them, because some keep them for themselves
  const options = { signal, capture: true };
  window.addEventListener('pointerdown', ({ pointerId }) => {
    if (isOpen()) pressed.add(pointerId);
    else pressed.delete(pointerId);
  }, options);
  window.addEventListener('pointercancel', ({ pointerId }) => { pressed.delete(pointerId); }, options); // It scrolls
  window.addEventListener('click', (e) => {
    // Some browsers do not say whose click it is
    const { pointerId } = e as Partial<PointerEvent>;
    const counts = pointerId === undefined ? pressed.size > 0 : pressed.delete(pointerId);
    if (pointerId === undefined) pressed.clear();
    if (counts) act();
  }, options);
  window.addEventListener('keydown', (e) => {
    pressed.clear(); // Or the click that Space makes of a button would count, after a finger that made none
    if (!ENTER.includes(e.code) || isShortcut(e)) return;
    e.preventDefault(); // Or it would also press the button that has the focus
    if (!e.repeat && isOpen()) act();
  }, options);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) guard(GUARD_AFTER_RETURN); }, { signal });
}
