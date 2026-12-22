/**
 * Checks that fail today for a known reason: { journey: { 'check label': reason } }.
 *
 * Only the named check is excused. When it passes, the run fails with "unexpected pass" until the
 * entry is removed here, so that a later regression is not hidden. The change that fixes a check
 * removes its entry. Tasks are those of docs/superpowers/plans/2026-12-22-finish-the-port.md.
 */

export const KNOWN_FAILURES = {
  steering: {
    'd: right turns right: the view moves left': 'Task 2: the scene is mirrored',
    'ArrowRight: right turns right: the view moves left': 'Task 2: the scene is mirrored',
    'a: left turns left: the view moves right': 'Task 2: the scene is mirrored',
    'ArrowLeft: left turns left: the view moves right': 'Task 2: the scene is mirrored',
    'after turning, stars still stream towards the player': 'Task 2: stars move along the turned axis of the sector',
  },
  enemies: {
    'they appear ahead, whichever way the ship turned before': 'Task 2: placed relative to the turned sector',
    'flying fast brings the ship closer to them': 'Task 2: speed does not move enemies',
  },
  kill: {
    'after turning the ship, an enemy in the crosshairs can still be hit': 'Task 2: collisions mix two coordinate systems',
    'and an explosion to see': 'Task 8: explosion effects exist, but nothing uses them',
  },
  'aft-view': {
    'aft torpedoes fly backwards': 'Task 3: the sign is applied twice',
  },
  'double-hit': {
    'and the galaxy knows it': 'Task 3: both torpedoes count as a kill',
  },
  returning: {
    'the two that were left are there': 'Task 3: enemyTypes is not shortened, in iOS neither',
  },
  shields: {
    'raised shields tint the view blue, lowered ones do not': 'Task 4: the tint is always on',
    'a hit flashes the shields': 'Task 4: sets an opacity above 1, which is the same as 1',
    'the computer says how strong they still are': 'Task 4: announceShields() is never called',
    'SHIELD FAILURE! is shown and sounds an alarm': 'Task 4: activateAlert() is never called',
    'destroyed shields cannot be raised': 'Task 4: F does not look at the damage',
  },
  death: {
    'nothing of the first game still listens to the keys': 'Task 5: listeners are never removed',
  },
  gamepad: {
    'the stick sideways turns the ship, as the joystick does': 'Task 5: the axes are swapped',
    'the stick up pitches the ship, as the joystick does': 'Task 5: the axes are swapped',
    'LB closes the map': 'Task 5: the gamepad is not read while the map is open',
  },
  'galactic-map': {
    'an arrow moves the target once after using the slider': 'Task 5: the slider and the game both react',
    'a warp to the own sector is refused with the failure sound': 'Task 5: refused in silence',
    'a button switches to the 3D map': 'Task 12: the 3D map exists, but nothing opens it',
  },
  'object-viewer': {
    'and draws each of them': 'Task 11: without internet the ships and the station stay invisible',
    'F10 goes back too': 'Task 5: the viewer swallows the key',
    'the game loads nothing from other servers': 'Task 11: the viewer loads its light from babylonjs.com',
  },
  torpedoes: {
    'nothing fires while the galactic map is open': 'Task 5: Space ignores the view',
    'it leaves a glowing trail': 'Task 8: trails exist, but nothing uses them',
  },
  'invert-axis': {
    'the keys pitch the other way too': 'Task 5: only the joystick is inverted',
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
    'it is straight ahead, whichever way the ship turned before': 'Task 2: placed relative to the turned sector',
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
