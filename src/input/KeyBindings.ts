/**
 * What the keys of the game do, apart from steering, which InputManager reads. Controls says which keys there are.
 * They go by e.code (the physical key), so that an active IME on Windows cannot break them.
 * With Ctrl, Alt or Cmd they belong to the browser, as Ctrl and - to zoom.
 */

import type { Commands } from '@/input/Commands';
import { ACTION_KEYS, MAP_KEYS, type Key } from '@/input/Controls';
import { createShortcutFilter } from '@/input/Modifiers';

type Action = keyof typeof ACTION_KEYS | keyof typeof MAP_KEYS;

const KEYS = Object.entries({ ...ACTION_KEYS, ...MAP_KEYS }) as [Action, Key][];
const ACTION_OF = new Map(KEYS.flatMap(([action, { codes }]) => codes.map((code) => [code, action] as const)));
/** Keys that act once however long they are held. The browser repeats a held key */
const ONCE = new Set(KEYS.flatMap(([, { codes, once }]) => (once ? codes : [])));

export function bindKeys(
  commands: Omit<Commands, 'allowed' | 'setTarget' | 'pause'>,
  screens: { toggleHelp(): void; toggleViewer(): void; openGuide(): void },
  signal: AbortSignal,
): void {
  const act: Record<Action, (code: string) => void> = {
    fire: () => commands.fire(),
    speed: (code) => commands.setSpeed(Number(code.at(-1))),
    faster: () => commands.changeSpeed(1),
    slower: () => commands.changeSpeed(-1),
    shields: () => commands.toggleShields(),
    view: () => commands.toggleView(),
    map: () => commands.toggleMap(),
    tactical: () => commands.toggleTactical(),
    pause: () => commands.togglePause(),
    help: () => screens.toggleHelp(),
    guide: () => screens.openGuide(),
    viewer: () => screens.toggleViewer(),
    previousSector: () => commands.moveTarget(-1),
    nextSector: () => commands.moveTarget(1),
    rowUp: () => commands.moveTarget(-16),
    rowDown: () => commands.moveTarget(16),
    warp: () => commands.engageWarp(),
  };
  const isShortcut = createShortcutFilter();
  window.addEventListener('keydown', (e) => {
    if (isShortcut(e)) return;
    // Or Enter would also press the button that was clicked last, F1 open the help of the browser, and F10 its menu
    if (['Enter', 'NumpadEnter', 'F1', 'F10'].includes(e.code)) e.preventDefault();
    if (e.repeat && ONCE.has(e.code)) return;
    const action = ACTION_OF.get(e.code);
    if (action) act[action](e.code);
  }, { signal });
}
