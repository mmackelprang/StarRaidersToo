/**
 * The player's guide, guide.html: fills in everything that the game knows better than a text could.
 * A control is named by <span data-control="fire">, a list by data-list, a colour of the map by data-colour.
 */

import '@/guide/guide.css';
import { rankArray } from '@/core/types';
import { ACTION_KEYS, GAMEPAD_BUTTONS, MAP_KEYS, STEERING_KEYS, TOUCH_BUTTONS } from '@/input/Controls';
import { CLOSE_GUIDE, isCloseKey } from '@/ui/GuideOverlay';
import { MAP_COLOURS } from '@/ui/mapColours';

// Over the game, which has its own button to go back
if (window.parent !== window) {
  document.documentElement.classList.add('over-game');
  window.addEventListener('keydown', (e) => {
    if (!isCloseKey(e)) return;
    e.preventDefault(); // Also of a held key, or the browser would open its own help
    if (!e.repeat) window.parent.postMessage(CLOSE_GUIDE, location.origin);
  });
}

type Row = readonly [control: string, what: string];

const keyRows = (keys: Record<string, { key: string; guide: string }>): Row[] =>
  Object.values(keys).map(({ key, guide }) => [key, guide]);
const buttonRows = (buttons: Record<string, { text: string; guide: string }>): Row[] =>
  Object.values(buttons).map(({ text, guide }) => [text, guide]);

const TABLES: Record<string, Row[]> = {
  keys: [...keyRows(STEERING_KEYS), ...keyRows(ACTION_KEYS)],
  'map-keys': keyRows(MAP_KEYS),
  touch: [['Joystick', 'Steer. Push it up and the nose goes down, like in an airplane'], ...buttonRows(TOUCH_BUTTONS)],
  gamepad: [['Left stick', 'Steer. Forward puts the nose down'], ...buttonRows(GAMEPAD_BUTTONS)],
};

function known<T>(table: Record<string, T>, name = ''): T {
  if (!(name in table)) throw new Error(`The guide asks for "${name}", which the game does not have`);
  return table[name];
}

const element = (tag: string, text: string) => Object.assign(document.createElement(tag), { textContent: text });

for (const table of document.querySelectorAll<HTMLElement>('[data-list]')) {
  if (table.dataset.list === 'ranks') {
    table.append(...rankArray.map((rank) => element('li', rank)));
    continue;
  }
  for (const [control, what] of known(TABLES, table.dataset.list)) {
    const row = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.append(element('kbd', control));
    row.append(name, element('td', what));
    table.append(row);
  }
}

// The key, and the button for touch where there is one
const keys: Record<string, { key: string }> = { ...ACTION_KEYS, ...MAP_KEYS };
const buttons: Record<string, { text: string }> = TOUCH_BUTTONS;
for (const place of document.querySelectorAll<HTMLElement>('[data-control]')) {
  const name = place.dataset.control;
  place.append(element('kbd', known(keys, name).key));
  if (name && name in buttons) place.append(' or ', element('kbd', buttons[name].text));
}

for (const place of document.querySelectorAll<HTMLElement>('[data-colour]')) {
  place.style.color = known<string>(MAP_COLOURS, place.dataset.colour);
}
