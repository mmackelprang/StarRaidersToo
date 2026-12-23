/**
 * The keys of the game, apart from steering, which InputManager reads.
 * They go by e.code (the physical key), so that an active IME on Windows cannot break them.
 * With Ctrl, Alt or Cmd they belong to the browser, as Ctrl and - to zoom.
 */

import type { Commands } from '@/input/Commands';
import { createShortcutFilter } from '@/input/Modifiers';

/** Keys that act once however long they are held. The browser repeats a held key */
const ONCE = new Set(['KeyV', 'KeyG', 'KeyH', 'KeyT', 'KeyF', 'KeyP', 'Enter', 'NumpadEnter', 'F10']);

export function bindKeys(
  commands: Omit<Commands, 'allowed' | 'setTarget' | 'pause'>,
  screens: { toggleHelp(): void; toggleViewer(): void },
  signal: AbortSignal,
): void {
  const isShortcut = createShortcutFilter();
  window.addEventListener('keydown', (e) => {
    if (isShortcut(e)) return;
    // Or Enter would also press the button that was clicked last, and F10 open the menu of the browser
    if (['Enter', 'NumpadEnter', 'F10'].includes(e.code)) e.preventDefault();
    if (e.repeat && ONCE.has(e.code)) return;

    const digit = /^(?:Digit|Numpad)(\d)$/.exec(e.code);
    if (digit) {
      commands.setSpeed(Number(digit[1]));
      return;
    }
    switch (e.code) {
      case 'Space': commands.fire(); break;
      case 'KeyF': commands.toggleShields(); break;
      case 'KeyV': commands.toggleView(); break;
      case 'KeyG': commands.toggleMap(); break;
      case 'KeyT': commands.toggleTactical(); break;
      case 'Equal': case 'NumpadAdd': commands.changeSpeed(1, e.repeat); break;
      case 'Minus': case 'NumpadSubtract': commands.changeSpeed(-1, e.repeat); break;
      case 'ArrowLeft': commands.moveTarget(-1); break;
      case 'ArrowRight': commands.moveTarget(1); break;
      case 'ArrowUp': commands.moveTarget(-16); break;
      case 'ArrowDown': commands.moveTarget(16); break;
      case 'Enter': case 'NumpadEnter': commands.engageWarp(); break;
      case 'KeyP': commands.togglePause(); break;
      case 'KeyH': screens.toggleHelp(); break;
      case 'F10': screens.toggleViewer(); break;
    }
  }, { signal });
}
