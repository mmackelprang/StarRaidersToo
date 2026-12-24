/**
 * Every key, button for touch and button of a gamepad, once. The game binds what is here, and the help and the
 * player's guide (guide.html) list what is here, so neither can name a control that does not exist.
 *
 * It must load without the game: the guide has no Babylon.js.
 */

export interface Key {
  /** KeyboardEvent.code, which goes by the place on the keyboard */
  readonly codes: readonly string[];
  /** As the player reads it */
  readonly key: string;
  /** For the help in the game, which has little room. A key without it shares the line of the one before */
  readonly help?: string;
  /** Where that line is about two keys */
  readonly helpKey?: string;
  /** With INVERT AXIS on, where that differs */
  readonly helpInverted?: string;
  /** For the guide */
  readonly guide: string;
  /** Acts once however long it is held */
  readonly once?: true;
}

const digits = Array.from({ length: 10 }, (_, digit) => digit);

/** InputManager reads them, for as long as they are held */
export const STEERING_KEYS = {
  forward: { codes: ['KeyW', 'ArrowUp'], key: 'W / \u2191', help: 'Nose Down', helpInverted: 'Nose Up', guide: 'Nose down, like pushing the stick of an airplane' },
  back: { codes: ['KeyS', 'ArrowDown'], key: 'S / \u2193', help: 'Nose Up', helpInverted: 'Nose Down', guide: 'Nose up, like pulling the stick' },
  left: { codes: ['KeyA', 'ArrowLeft'], key: 'A / \u2190', help: 'Rotate Left', guide: 'Turn left' },
  right: { codes: ['KeyD', 'ArrowRight'], key: 'D / \u2192', help: 'Rotate Right', guide: 'Turn right' },
} as const satisfies Record<string, Key>;

export const ACTION_KEYS = {
  fire: { codes: ['Space'], key: 'SPACE', help: 'Fire Torpedo', guide: 'Fire a torpedo' },
  speed: { codes: digits.flatMap((digit) => [`Digit${digit}`, `Numpad${digit}`]), key: '0-9', help: 'Set Speed', guide: 'Set the speed: 0 stops, 9 is the fastest' },
  faster: { codes: ['Equal', 'NumpadAdd'], key: '+', helpKey: '+ / -', help: 'Speed Up / Down', guide: 'One faster' },
  slower: { codes: ['Minus', 'NumpadSubtract'], key: '-', guide: 'One slower' },
  shields: { codes: ['KeyF'], key: 'F', help: 'Toggle Shields', guide: 'Shields up or down', once: true },
  view: { codes: ['KeyV'], key: 'V', help: 'Toggle Fore/Aft View', guide: 'Look ahead or behind you', once: true },
  map: { codes: ['KeyG'], key: 'G', help: 'Galactic Map', guide: 'Open or close the galactic map', once: true },
  tactical: { codes: ['KeyT'], key: 'T', help: 'Tactical Display', guide: 'Show or hide the scanner and the numbers', once: true },
  pause: { codes: ['KeyP'], key: 'P', help: 'Pause Game', guide: 'Pause. Leaving the tab pauses too', once: true },
  help: { codes: ['KeyH'], key: 'H', help: 'This Help Screen', guide: 'Show or hide the list of keys', once: true },
  guide: { codes: ['F1'], key: 'F1', help: 'How to Play', guide: 'Open this guide over the game, and go back. The game waits', once: true },
  viewer: { codes: ['F10'], key: 'F10', help: 'Object Viewer', guide: 'Look at the ships, the starbase and the torpedoes up close', once: true },
} as const satisfies Record<string, Key>;

/** On the open map. The arrows steer in flight */
export const MAP_KEYS = {
  previousSector: { codes: ['ArrowLeft'], key: '\u2190', helpKey: '\u2190 / \u2192', help: 'Prev / Next Sector', guide: 'One sector left' },
  nextSector: { codes: ['ArrowRight'], key: '\u2192', guide: 'One sector right' },
  rowUp: { codes: ['ArrowUp'], key: '\u2191', helpKey: '\u2191 / \u2193', help: 'Up / Down Row', guide: 'One row up' },
  rowDown: { codes: ['ArrowDown'], key: '\u2193', guide: 'One row down' },
  warp: { codes: ['Enter', 'NumpadEnter'], key: 'ENTER', help: 'Engage Warp', guide: 'Warp to the chosen sector', once: true },
} as const satisfies Record<string, Key>;

/** `name` is for a screen reader */
export const TOUCH_BUTTONS = {
  map: { text: 'MAP', name: 'MAP of the galaxy', guide: 'Open the galactic map' },
  tactical: { text: 'TAC', name: 'TACTICAL display', guide: 'Show or hide the scanner and the numbers' },
  view: { text: 'VIEW', name: 'VIEW ahead or aft', guide: 'Look ahead or behind you' },
  shields: { text: 'SHIELDS', name: 'SHIELDS', guide: 'Shields up or down' },
  faster: { text: 'SPEED +', name: 'SPEED +', guide: 'One faster' },
  slower: { text: 'SPEED \u2212', name: 'SPEED \u2212', guide: 'One slower' },
  fire: { text: 'FIRE', name: 'FIRE', guide: 'Fire a torpedo' },
  pause: { text: 'PAUSE', name: 'PAUSE', guide: 'Pause, at the top left' },
} as const;

/** `buttons` are indices of the Standard Gamepad mapping */
export const GAMEPAD_BUTTONS = {
  fire: { buttons: [0, 7], text: 'A / RT', guide: 'Fire a torpedo' },
  shields: { buttons: [6], text: 'LT', guide: 'Shields up or down' },
  view: { buttons: [1], text: 'B', guide: 'Look ahead or behind you' },
  map: { buttons: [4], text: 'LB', guide: 'Open or close the galactic map' },
  pause: { buttons: [9], text: 'START', guide: 'Pause' },
} as const;
