/** With Ctrl, Alt or Cmd held a key is a shortcut of the browser or the system, not a command of the game. Shift does not count */
export function isShortcut(e: KeyboardEvent): boolean {
  return e.ctrlKey || e.altKey || e.metaKey;
}
