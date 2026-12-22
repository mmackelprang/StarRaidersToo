/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected pass" until the
 * entry is removed here, so that a later regression is not hidden. The change that fixes a check
 * removes its entry. Tasks are those of docs/superpowers/plans/2026-12-22-finish-the-port.md.
 */

export const KNOWN_FAILURES = {
  'galactic-map': {
    'a button switches to the 3D map': 'Task 12: the 3D map exists, but nothing opens it',
  },
  'object-viewer': {
    'and draws each of them': 'Task 11: without internet the ships and the station stay invisible',
    'the game loads nothing from other servers': 'Task 11: the viewer loads its light from babylonjs.com',
  },
  loading: {
    'while sounds load, the screen says so': 'Task 11: the screen stays black',
  },
  touch: {
    'there is a button for fire': 'Task 12: touch has the joystick only',
    'there is a button for shields': 'Task 12: touch has the joystick only',
    'there is a button for the aft view': 'Task 12: touch has the joystick only',
    'there is a button for the galactic map': 'Task 12: touch has the joystick only',
    'there is a button for the speed': 'Task 12: touch has the joystick only',
  },
};
