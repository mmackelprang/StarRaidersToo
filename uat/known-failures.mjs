/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected pass" until the
 * entry is removed here, so that a later regression is not hidden. The change that fixes a check
 * removes its entry. Tasks are those of docs/superpowers/plans/2026-12-22-finish-the-port.md.
 */

export const KNOWN_FAILURES = {
  kill: {
    'and an explosion to see': 'Task 8: explosion effects exist, but nothing uses them',
  },
  'galactic-map': {
    'a button switches to the 3D map': 'Task 12: the 3D map exists, but nothing opens it',
  },
  'object-viewer': {
    'and draws each of them': 'Task 11: without internet the ships and the station stay invisible',
    'the game loads nothing from other servers': 'Task 11: the viewer loads its light from babylonjs.com',
  },
  torpedoes: {
    'it leaves a glowing trail': 'Task 8: trails exist, but nothing uses them',
  },
  'refresh-rate': {
    'a torpedo flies as far in half a second at 120 Hz as at 60': 'Task 6: the game counts frames',
  },
  'warp-again': {
    'no enemies in the warp tunnel': 'Task 6: the timer of the first arrival still runs',
  },
  'starbase-left': {
    'leaving early means no repair': 'Task 6: the repair timer still runs',
  },
  'starbase-lost': {
    'a destroyed starbase repairs nothing': 'Task 6: the repair timer still runs, in iOS too although it says "aborted"',
  },
  pause: {
    'P stops the game': 'Task 6: there is no pause key',
  },
  starbase: {
    '"Standby for repairs" is shown': 'Task 7: no messages at the starbase',
    'the repair beam is seen': 'Task 7: no repair beam',
    '"Repairs completed" is shown': 'Task 7: no messages at the starbase',
  },
  tactical: {
    'the scanner shows the enemy': 'Task 9: updateTargets() is never called',
    'phi follows a turn': 'Task 9: reads a rotation that is not in use',
    'theta follows a pitch': 'Task 9: reads a rotation that is not in use',
  },
  menu: {
    'the difficulty button goes from easy to hard: Pilot, Commander, Warrior, Zylon Lord, Cadet': 'Task 10: Warrior and Commander are swapped',
    'menu buttons beep': 'Task 10: only the game itself has sound',
    'music plays after the first click': 'Task 10: MusicPlayer is never used',
  },
  prologue: {
    'typing makes its sound': 'Task 10: TelemetryAudio is never used',
  },
  victory: {
    'a victory does not sound like a death': 'Task 10: every end plays the death explosion',
  },
  warp: {
    'the voice names the same sector as the HUD: gamma one two': 'Task 10: the voice counts from 0, the HUD and iOS from 1',
  },
  volumes: {
    'ship_hum plays at 1': 'Task 10: 0.08 here',
    'photon_sound plays at 1': 'Task 10: 0.3 here',
    'torpedo_fail plays at 0.5': 'Task 10: 0.2 here',
    'shieldsUp plays at 0.5': 'Task 10: 0.6 here',
    'shieldsDown plays at 0.5': 'Task 10: 0.6 here',
    'galacticMap plays at 0.5': 'Task 10: 0.6 here',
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
