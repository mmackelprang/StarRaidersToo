/** With Ctrl, Alt or Cmd held a key is a shortcut of the browser or the system, not a command of the game. Shift does not count */
export function isShortcut(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.altKey || e.metaKey;
}

/**
 * Tells for every keydown whether it belongs to a shortcut. If Ctrl comes up before the other key, the browser repeats
 * that one without Ctrl: such repeats still belong to the shortcut, until the key is pressed again
 */
export function createShortcutFilter(): (e: KeyboardEvent) => boolean {
  const begunAsShortcut = new Set<string>();
  return (e) => {
    if (e.repeat) return isShortcut(e) || begunAsShortcut.has(e.code);
    if (isShortcut(e)) begunAsShortcut.add(e.code);
    else begunAsShortcut.delete(e.code);
    return isShortcut(e);
  };
}
