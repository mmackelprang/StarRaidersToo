# Finish the Port Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Star Raiders Too play like the iOS game *Zylon Defenders*, with every difference either fixed or decided on purpose.

**Architecture:** The structure stays: ship at the origin, `SectorObjectsNode` turns around it, HTML over a Babylon.js canvas. New are one right-handed
coordinate system with explicit conversions, a game clock that owns all timing, and one set of commands behind keys, gamepad and touch.

**Tech Stack:** TypeScript strict, Babylon.js 7, Vite 6, Vitest 3 (`NullEngine` for real game classes), Playwright 1.58.2, Python 3 with numpy and ffmpeg for sounds.

**Spec:** The Swift source of the iOS game (<https://github.com/jglasse/ZylonDefenders>, locally `../zylondefenders/zylons/`). `docs/uat/README.md` section 4 sums up its behaviour, and the Decisions below say where we depart from it.

## Where the project stands (2026-12-22)

Playable from menu to rank, with sound, 128 sectors, warp, starbases, combat, map and gamepad. Verified working in the browser: energy use, difficulty and
galaxy generation, speed keys, touch joystick, resizing, help, the whole prologue, game over with rank, and 120 random key presses in a row without an error.

| Check | Result |
|---|---|
| Unit tests | 285 pass, but most repeat formulas instead of running the game's classes. They missed everything below |
| UAT suite, 35 journeys | 8 pass, 27 contain known failures (60 checks). Each is listed with its task in `uat/known-failures.mjs` |
| Sounds | 32 of 77 differed from iOS. Ported again, now all 77 match. Volumes and missing sounds: Task 10 |

The faults that matter most: after turning, torpedoes pass through enemies; left and right are swapped; aft torpedoes fly forward; the game runs twice as fast on a
120 Hz screen; touch players cannot fire.

## Decisions

Defaults this plan uses unless the owner says otherwise.

| # | Question | Default, and why |
|---|---|---|
| D1 | iOS brings destroyed ships back when you return to a sector | Fix it. It contradicts the count on the map |
| D2 | iOS repairs the ship even after "Repairs aborted" | No repair when the station is gone or you left. The message says so |
| D3 | Aft view on iOS is upside down | Keep ours upright. Turning right moves things left in both views |
| D4 | Does Invert Axis also apply to keys and gamepad? | Yes. A setting that works for one device only looks broken |
| D5 | Shield strength by voice (iOS has the files, never plays them) | Play it after each hit. `VoiceAnnouncer.announceShields()` exists for it |
| D6 | Pause | P, as `pauseGame()` on iOS. Hiding the tab pauses too |
| D7 | Start the galactic map in 2D or 3D? | 2D, with a button for 3D. iOS starts in 3D, but 2D works for keyboard and touch today. *Changed later: it opens in 3D, as on iOS* |
| D8 | Detailed iOS models | Task 14. The owner approved publishing the four restored models on 2026-12-22, knowing that the iOS repository has no licence. Fighters use their own model, where iOS shows the Scout |
| D9 | System damage, fleets that move, sieges, companion controller | Not in this plan. iOS has only stubs, so each needs a design first |

## Global Constraints

- iOS values, exactly: torpedo speed 95/60 per frame, lifespan 140 frames, hit cost `5 * difficulty`, energy 10000, warp 6 s, enemies 1 s later, station at `(0, 0, -50)`, repair at 8 s.
- Player's view: x right, y up, **-z ahead**. Never compare a local position with a world position.
- Game logic uses `GameClock` (from Task 6 on), never `setTimeout`, `Date.now()` or `performance.now()`. Pure decoration (flashes, typed letters, menu fades) may use browser timers, cleared in `dispose()`.
- The game loads nothing from other servers.
- No new runtime dependencies, except `@babylonjs/loaders` in Task 14.
- A fix removes its entries from `uat/known-failures.mjs` in the same commit. Nothing else may be added there without a reason that names a task.
- Tests run the real classes. No unit test over 5 seconds, no fixed ports, no shared files.
- Player text uses the iOS wording.
- After every task: `npx tsc --noEmit`, `npx vitest run` and `npm run uat` exit with 0. Do not pipe them.

## Review Focus

1. Warp started or game ended while a timer runs (repair, arrival, bad idea): nothing of the old sector may act in the new one. Task 6.
2. Tab hidden for minutes, then shown: the game was paused and does not jump ahead. Task 6.
3. Two or more games without a reload: nothing doubled, louder or faster. Task 5.
4. Browser blocks sound until the first click, or a sound file is missing: the game starts and says nothing wrong. Tasks 10 and 11.
5. Phone held sideways (667 x 375): buttons, joystick, scanner and HUD do not cover each other. Task 12.

---

### Task 1: Baseline

**Files:**
- Create: `gate.toml`, `tests/helpers/scene.ts`, `tests/combat/TurnedSector.test.ts`
- Merge: `origin/main` (brings `branding/`)

**Interfaces:**
- Produces: `createTestScene(): Scene` (a `Scene` on a `NullEngine`); `createCombat(scene): { combat: CombatManager; sector: SectorObjectsNode; ship: ZylonShip; log: string[] }`, where `log` receives `'playerDestroyed' | 'enemyDestroyed' | 'stationDestroyed' | 'shieldHit' | 'sectorCleared'`; `placeAsSeen(sector, object, position: Vector3): void` puts an object at a place in the player's view.

- [ ] **Step 1:** Merge `origin/main`. Expected: no conflicts, `branding/` present.
- [ ] **Step 2:** Create `gate.toml` with base `origin/main`; `[full]` steps `npx tsc --noEmit`, `npm test`, `npx vite build`; `[nightly]` step `npm run uat`. Follow `../StarRaiders-ts/gate.toml` for the WSL variants.
- [ ] **Step 3:** Write the helpers and a test that passes today, as proof that real classes run without a browser:

```ts
it('a torpedo destroys an enemy straight ahead', () => {
  const { combat, sector, ship, log } = createCombat(createTestScene());
  combat.spawnEnemies([ShipType.Destroyer]);
  const enemy = combat.activeEnemies[0];
  enemy.maneuver = () => false;
  placeAsSeen(sector, enemy, new Vector3(0, 0, -30));
  combat.fireZylonTorpedo(ship, 1, ViewMode.ForeView);
  for (let i = 0; i < 40; i++) combat.update(ship, 1, 1 / 60);
  expect(log).toContain('enemyDestroyed');
});
```

  Add `get activeEnemies(): readonly HumonShip[]` to `CombatManager` for it.
- [ ] **Step 4:** Run `gate full`. Expected: exit 0. Commit `test: run the real combat classes in unit tests`.

### Task 2: One coordinate system

**Files:**
- Modify: `src/scene/SceneSetup.ts`, `src/scene/SectorObjectsNode.ts`, `src/combat/CollisionHandler.ts`, `src/combat/CombatManager.ts`, `src/scene/StarfieldManager.ts`, `src/Game.ts`
- Test: `tests/combat/TurnedSector.test.ts`, `tests/scene/StarfieldManager.test.ts`

**Interfaces:**
- Produces: `SectorObjectsNode.toWorld(local: Vector3): Vector3`, `SectorObjectsNode.toLocal(world: Vector3): Vector3`. Both compute the world matrix first. `CombatManager` and `StarfieldManager` take the `SectorObjectsNode` instead of its `TransformNode`. `checkCollisions(pool, enemies, station, sector)`.
- `CombatManager.update()` moves each enemy by `ship.currentSpeed / 5` along world +z before its maneuver.

Turning on `scene.useRightHandedSystem` was tried on this branch: all four steering checks then pass, and ships still look right.

- [ ] **Step 1: Failing tests**, each for a sector turned by `applyJoystickInput(0, a)` with `a` = 0, π/2 and π:
  - the test of Task 1: `expect(log).toContain('enemyDestroyed')`
  - a station at view `(0, 0, -50)` is hit: `expect(log).toContain('stationDestroyed')`
  - new enemies: `sector.toWorld(enemy.position)` has x in [-10, 10], y in [-12, 12], z in [-90, -60]
  - `spawnStation()`: `sector.toWorld(station.position)` is close to `(0, 0, -50)`
  - an enemy torpedo starts at `sector.toWorld(enemy.position)`
  - speed 5 for 30 frames: a held enemy's world z grows by 30, its x and y stay
  - `updateStars(5)`: each star's world z grows by `5 * 0.4`, its world x and y stay
  - `toLocal(toWorld(v))` equals `v` to 4 digits
- [ ] **Step 2:** Run `npx vitest run tests/combat tests/scene`. Expected: the turned cases fail, and speed in all cases.
- [ ] **Step 3:** Implement. Maneuvers stay in local space as on iOS, but the test "advance if z < -20" uses the world position. A zig-zag under way must not undo the movement by speed: add the same world shift to `maneuverStart` and `maneuverTarget` through `HumonShip.shift(local: Vector3): void`. Nearest distance uses world positions.
- [ ] **Step 4:** Set `scene.useRightHandedSystem = true`. Look at the screenshots of `enemies`, `starbase`, `aft-view`, `warp` and `object-viewer`: no model inside out, ships facing the player.
- [ ] **Step 5:** Remove the `Task 2` entries from the known failures. `npm run uat` exits with 0. Commit `fix: aim, steer and spawn correctly in every direction`.

### Task 3: Torpedoes and kills

**Files:**
- Modify: `src/combat/CombatManager.ts`, `src/combat/CollisionHandler.ts`, `src/galaxy/GalaxyMapModel.ts`, `src/Game.ts`
- Test: `tests/combat/Kills.test.ts`, `tests/galaxy/GalaxyMapModel.test.ts`

**Interfaces:**
- Produces: `GalaxyMapModel.removeShip(index: number, type: ShipType): boolean`, which takes one ship of that type out of `enemyTypes` and the count, clears the sector after the last one, and returns whether the sector is now clear. `CombatCallbacks.onSectorCleared` fires once per sector.

- [ ] **Step 1: Failing tests**
  - aft view: after one update the torpedo's z is greater than 0
  - two torpedoes touch one enemy in the same frame: `log` has exactly one `'enemyDestroyed'`, and the second torpedo flies on
  - `removeShip(5, ShipType.Scout)` on `[Scout, Destroyer]` leaves `enemyTypes` `[Destroyer]`, count 1, and returns `false`; the last one returns `true` with type `Empty`
  - 100 updates after the last kill: `log` has exactly one `'sectorCleared'`
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. An enemy or station that was already hit this frame is no target. The all-clear plays `enemyAlert` as in `decrementEnemyCount()`.
- [ ] **Step 4:** Remove the `Task 3` entries, run everything, commit `fix: aft torpedoes, double kills and ships that came back`.

### Task 4: Shields

**Files:**
- Modify: `src/entities/ZylonShip.ts`, `src/ui/HudOverlay.ts`, `src/combat/CombatManager.ts`, `src/Game.ts`
- Test: `tests/entities/ZylonShip.test.ts`, `tests/combat/Shields.test.ts`

**Interfaces:**
- Produces: `ZylonShip.toggleShields(): 'up' | 'down' | 'refused'`; `HudOverlay.setShields(up: boolean): void`; callback `onShieldsFailed: () => void`.

- [ ] **Step 1: Failing tests**
  - with `shieldIntegrity` destroyed, `toggleShields()` returns `'refused'` and `shieldsAreUp` stays `false`; after `repair()` it returns `'up'`
  - at difficulty 5 with strength 25, one hit: strength 0, shields down, `onShieldsFailed` called once, player alive
- [ ] **Step 2:** Run them. Expected: FAIL. Implement. Refused plays `torpedo_fail`.
- [ ] **Step 3:** Tint: hidden while down, alpha 0.14 while up. Flash: 0.6 and 0.14 in turn, 50 to 100 ms each, as `HUD.shieldFlash()`. Set the alpha in the colour, not an opacity above 1.
- [ ] **Step 4:** On failure call `alertSystem.activateAlert('SHIELD FAILURE!')`; deactivate it on repair and warp. After each hit call `voiceAnnouncer.announceShields(strength)` (D5).
- [ ] **Step 5:** Remove the `Task 4` entries, run everything, commit `fix: shields show their state, fail loudly and stay down`.

### Task 5: Input

**Files:**
- Create: `src/input/Commands.ts`
- Modify: `src/Game.ts`, `src/input/InputManager.ts`, `src/input/GamepadController.ts`, `src/ui/GalacticMapOverlay.ts`, `src/ui/ObjectViewer.ts`, `src/scene/SceneSetup.ts`, `src/ui/HelpOverlay.ts`
- Test: `tests/input/GamepadController.test.ts`, `tests/input/Commands.test.ts`

**Interfaces:**
- Produces: `class Commands` with `fire()`, `toggleShields()`, `toggleView()`, `toggleMap()`, `toggleTactical()`, `setSpeed(n: number)`, `changeSpeed(delta: 1 | -1)`, `engageWarp()`, and `get allowed(): { fly: boolean; map: boolean }`. It alone decides what is possible now: `fly` (fire, speed, steering, view) is false during a warp, with the map open, paused or after the end. Shields follow the same rule but **do work with the map open**: the fight goes on behind it, and iOS keeps its command buttons there. Keys, gamepad and touch (Task 12) only call it.
- `GamepadController.poll()` returns `{ xThrust, yThrust }` with xThrust = pitch and yThrust = yaw, like `InputManager`.

- [ ] **Step 1: Failing tests**
  - stick `[1, 0]` gives `{ xThrust: 0, yThrust: 1 / 40 }`; stick `[0, -1]` (up) gives `{ xThrust: 1 / 40, yThrust: 0 }`
  - a button held for 10 polls acts once
  - with the map open `fire()` does nothing, and `toggleMap()` closes it
- [ ] **Step 2:** Implement `Commands` and use it everywhere. Poll the gamepad in every frame, also with the map open.
- [ ] **Step 3:** Register every window listener with an `AbortController` signal and abort it in `dispose()`: `Game`, `InputManager`, `createScene` (return a `dispose`), joystick.
- [ ] **Step 4:** Small ones: Invert Axis also turns keys and gamepad around (D4); the map slider ignores arrow keys, because the game handles them; a warp to the own sector plays `torpedo_fail`; quadrant buttons choose index 16, 48, 80 and 112, as `alpha()` to `delta()` on iOS; F10 closes the viewer; help says "W / ↑ Nose Down", "S / ↓ Nose Up" as with a flight stick, the other way round with Invert Axis on, and lists P.
- [ ] **Step 5:** Remove the `Task 5` entries, run everything, commit `fix: one set of commands for all input devices`.

### Task 6: Time

**Files:**
- Create: `src/core/GameClock.ts`
- Modify: `src/Game.ts`, `src/scene/EntitySpawner.ts`, `src/scene/WarpEffect.ts`, `src/ui/AlertSystem.ts`
- Test: `tests/core/GameClock.test.ts`, `tests/scene/EntitySpawner.test.ts`

**Interfaces:**
- Produces:

```ts
class GameClock {
  static readonly STEP = 1 / 60;
  paused: boolean;
  /** Feed real seconds. Calls onStep once per full 1/60 s, at most 5 times */
  advance(realSeconds: number, onStep: () => void): void;
  /** Run fn after some seconds of game time. 'sector' timers die with cancelSector() */
  after(seconds: number, fn: () => void, scope?: 'game' | 'sector'): void;
  cancelSector(): void;
}
```

- [ ] **Step 1: Failing tests**
  - 120 calls of `advance(1 / 120, …)` make 60 steps, and so do 30 calls of `advance(1 / 30, …)`
  - `advance(300, …)` makes 5 steps, and the rest is dropped
  - paused: no steps, and an `after(1, fn)` does not fire
  - `after(8, fn, 'sector')`, then `cancelSector()`: `fn` never runs, while a `'game'` timer does
  - `populateSector` in a starbase sector, then `cancelSector()` after 4 s: energy is not refilled
- [ ] **Step 2:** Run them, expect FAIL, implement. All per-frame game logic moves into `onStep`; drawing stays once per frame.
- [ ] **Step 3:** Replace `setTimeout` in warp, arrival, repair and "bad idea" by the clock. Call `cancelSector()` when a warp starts, when the station dies and at the end of the game.
- [ ] **Step 4:** P pauses and shows PAUSED; only P and H work then. `visibilitychange` to hidden pauses. Suspend the sound context while paused. Add to the `pause` journey: "a hidden tab pauses the game", by dispatching the event with `document.hidden` overridden.
- [ ] **Step 5:** The suite's frames last 16 ms and a game step 16.67 ms, so `step(n)` would play too few steps. Count steps in the game, expose the count through `uatHook`, and let `Game.step(n)` in `uat/driver.mjs` run until n steps were played. Do not loosen any check for it.
- [ ] **Step 6:** Remove the `Task 6` entries, run everything, commit `fix: same speed on every screen, and a pause`.

### Task 7: Starbase

**Files:**
- Create: `src/scene/RepairBeam.ts`
- Modify: `src/scene/EntitySpawner.ts`, `src/Game.ts`
- Test: `tests/scene/EntitySpawner.test.ts`

**Interfaces:**
- Consumes: `GameClock.after(…, 'sector')`.
- Produces: `class RepairBeam { constructor(scene: Scene, station: TransformNode); dispose(): void }`, a node named `repairBeam`. `EntitySpawner` takes `{ onMessage(text: string): void; onBeam(on: boolean): void; onRepaired(): void }`.

- [ ] **Step 1: Failing test** of the sequence in game time: 2 s message `Standby for repairs`; 3.25 s beam on; 8 s `ship.repair()`, message `Repairs completed`; 12 s message empty, beam off.
- [ ] **Step 2:** Implement. The text is typed by a `TelemetryDisplay` in the lower third, with its typing sound. `refuelComplete` plays at 8 s.
- [ ] **Step 3:** Station shot during the repair: beam off, `alert` sound, `Repairs aborted`, no repair (D2).
- [ ] **Step 4:** Remove the `Task 7` entries, run everything, look at the `starbase` screenshot, commit `feat: the starbase repair sequence`.

### Task 8: Explosions and trails

**Files:**
- Modify: `src/particles/ExplosionEffect.ts`, `src/particles/TorpedoTrail.ts`, `src/entities/Torpedo.ts`, `src/combat/CombatManager.ts`, `src/Game.ts`
- Test: `tests/particles/ExplosionEffect.test.ts`

**Interfaces:**
- Consumes: `SectorObjectsNode.toWorld`, existing `createExplosion`, `createShieldExplosion`, `createStationExplosion`, `createZylonTorpedoTrail`, `createHumonTorpedoTrail`.
- Produces: callbacks `onEnemyDestroyed(enemy, at: Vector3)` and `onStationDestroyed(station, at: Vector3)`, `at` in world space.

- [ ] **Step 1: Failing tests**
  - a kill in a sector turned by π/2 creates a system named `explosion` at the enemy's **world** position
  - a torpedo's trail emitter follows it, and is disposed with it
  - after 300 frames `scene.particleSystems` is empty
- [ ] **Step 2:** Implement. The trail's emitter is the mesh, not a copied position. Explosions drift by `speed / 10` per frame and stay in the turning sector, as on iOS. Station: eight explosions.
- [ ] **Step 3:** Remove the `Task 8` entries, run everything, look at the `kill` and `torpedoes` screenshots, commit `feat: explosions and torpedo trails`.

### Task 9: Tactical display and scanner

**Files:**
- Modify: `src/Game.ts`, `src/ui/ScannerDisplay.ts`, `src/scene/SectorObjectsNode.ts`
- Test: `tests/ui/ScannerTargets.test.ts`

**Interfaces:**
- Produces: `SectorObjectsNode.headingDegrees(): { theta: number; phi: number }`, 0 to 360, from the quaternion; `scannerTargets(enemies, station, sector, camera): ScannerTarget[]` in `ScannerDisplay.ts`.

- [ ] **Step 1: Failing tests**
  - a turn of 0.24 gives phi 13.75 or 346.25 and theta 0; a pitch the reverse. iOS computes phi from the wrong variable (`roty = abs(rotx…)`); do not copy that
  - enemy at view `(20, 0, -45)`: target `worldX` 20, `worldZ` -45, visible; at `(0, 0, 45)`: not visible
- [ ] **Step 2:** Implement. **Ahead is up on the scanner**: a target at z -45 is drawn above the centre.
- [ ] **Step 3:** The `tactical` journey must accept 346.25 as well as 13.75, since headings run from 0 to 360. Remove the `Task 9` entries, run everything, commit `feat: a scanner that shows the enemy`.

### Task 10: Sound

The files are right since `tools/port_audio.py`; this task plays them as iOS does.

**Files:**
- Create: `src/audio/volumes.ts`
- Modify: `src/main.ts`, `src/Game.ts`, `src/audio/{AudioManager,MusicPlayer,TelemetryAudio,VoiceAnnouncer,PhotonSoundPool,EngineSound,SoundEffects,AudioPreloader}.ts`, `src/ui/TelemetryDisplay.ts`, `src/screens/{MainMenu,PrologueScreen,GameOverScreen}.ts`
- Delete: `public/audio/photon_sound_alt.mp3` (unused, a louder mono copy of the same torpedo)
- Test: `tests/audio/VoiceAnnouncer.test.ts`, `tests/audio/volumes.test.ts`

**Interfaces:**
- Produces: `sectorClips(index: number): string[]`; `VOLUMES: Record<string, number>`, used by `AudioManager.playSound` when no volume is given; one `AudioManager` made in `main.ts` and passed to `Game` and all screens, so `Game.dispose()` no longer closes it.

- [ ] **Step 1: Failing tests**
  - `sectorClips(65)` is `['entering_sector', 'gamma', 'zero', 'two']`; `sectorClips(127)` is `['entering_sector', 'delta', 'three', 'two']`; `sectorClips(9)` is `['entering_sector', 'alpha', 'one', 'zero']`
  - volumes: `ship_hum` 1, `photon_sound` 1, `torpedo_fail`, `beep`, `shieldsUp`, `shieldsDown`, `galacticMap`, `alert`, `enemyAlert`, `refuelComplete`, `badIdea` 0.5, `forcefieldHit`, `hullHit`, `death` and explosions 0.6, `warpStart`, `warpEnd` 0.9, voices, `dreadnaught`, `zylonHope`, `wopr` 1
- [ ] **Step 2:** Implement. The hum fades over 1 s when the speed changes to or from 0.
- [ ] **Step 3:** Menu: difficulty Cadet, Pilot, Commander, Warrior, Zylon Lord; every button beeps; `dreadnaught` from the first click or key, fading over 1.5 s at the start. `MusicPlayer.fadeOut` stops at once today, because `currentGain` is never set: fix it.
- [ ] **Step 4:** Prologue: `zylonHope`, and `wopr` in a loop while letters appear, also on the end screen and at the starbase.
- [ ] **Step 5:** Victory plays no `death`; the screen flashes white four times, as `HUD.finalFlash()`. Never more than three flashes in one second.
- [ ] **Step 6:** Remove the `Task 10` entries, run everything and `python tools/port_audio.py check --source ../zylondefenders/zylons`, expect exit 0. Commit `fix: sounds, music and volumes as on iOS`.
- [ ] **Step 7:** Ask the owner to listen: hum, torpedo, explosions, voices, music. No tool here can judge that.

### Task 11: Loading and offline

**Files:**
- Modify: `src/audio/AudioPreloader.ts`, `src/Game.ts`, `src/ui/ObjectViewer.ts`, `vite.config.ts`
- Create: `src/ui/LoadingScreen.ts`
- Test: `tests/audio/AudioPreloader.test.ts`

**Interfaces:**
- Produces: `preloadAudio(manager, names: string[], onProgress?: (done: number, total: number) => void): Promise<string[]>`, which returns the names that failed; `EFFECTS` and `MUSIC` name lists.

- [ ] **Step 1: Failing tests:** a failing file is returned by name and does not reject; `onProgress` ends with `(total, total)`.
- [ ] **Step 2:** Implement. The game waits for effects and voices only, under `LOADING 12 / 75`. Music (13 of 16 MB) loads in the background. Failed names go to `console.warn`.
- [ ] **Step 3:** Object viewer: remove the `environmentTexture` from babylonjs.com, which without internet hides both ships and the station. Raise the viewer's lights until the ships are clearly visible.
- [ ] **Step 4:** Split Babylon.js into its own chunk with `manualChunks`. Expected: `npx vite build` without the 500 kB warning for our own code.
- [ ] **Step 5:** Remove the `Task 11` entries, run everything, commit `feat: loading screen, and no requests to other servers`.

### Task 12: Touch and the 3D map

**Files:**
- Create: `src/input/TouchControls.ts`
- Modify: `src/Game.ts`, `src/ui/GalacticMapOverlay.ts`, `src/ui/GalacticMap3D.ts`, `src/ui/HudOverlay.ts`
- Test: `uat/journeys/touch.mjs`, `uat/journeys/galactic-map.mjs`

**Interfaces:**
- Consumes: `Commands` (Task 5).
- Produces: `class TouchControls { constructor(parent: HTMLElement, commands: Commands); show(): void; hide(): void; dispose(): void }`

- [ ] **Step 1:** Extend `touch`: tapping FIRE makes a torpedo; tapping SHIELDS raises them; the joystick held with one finger while another taps FIRE still turns the ship; at 667 x 375 no two of buttons, joystick, scanner and HUD line overlap (compare bounding boxes). Expected: FAIL.
- [ ] **Step 2:** Implement buttons FIRE, SHIELDS, VIEW, MAP, TAC and SPEED + / −, at least 44 px, on the right. Shown when `matchMedia('(pointer: coarse)')` matches, hidden while a gamepad is connected, like the joystick.
- [ ] **Step 3:** Map: a button `3D` / `2D` that beeps and swaps `ClassicMapRenderer` and `GalacticMap3D` with the same target. Dragging turns it, pinching zooms from 0.75 to 1.2.
- [ ] **Step 4:** Remove the `Task 12` entries. `KNOWN_FAILURES` is now empty. Run everything, look at the screenshots, commit `feat: touch controls and the 3D map`.

### Task 14: The real iOS models

Runs after Task 12 and before Task 13. The owner approved on 2026-12-22 that the four restored models are published in this repository.

**Files:**
- Modify: `tools/scn2glb.py`, `src/entities/HumonShip.ts`, `src/entities/ZylonStation.ts`, `src/ui/ObjectViewer.ts`, `src/Game.ts`, `src/scene/SceneSetup.ts`, `.gitignore`, `package.json`, `docs/uat/README.md`
- Create: `src/models/ModelLibrary.ts`, `public/models/{scout,fighter,destroyer,station}.glb`, `tools/test_scn2glb.py`, `tests/models/ModelLibrary.test.ts`, `uat/journeys/models.mjs`

**Interfaces:**
- Produces: `ModelLibrary.load(scene, onProgress?): Promise<string[]>` (names that failed, never rejects); `ModelLibrary.attach(kind: 'scout' | 'fighter' | 'destroyer' | 'station', parent: TransformNode): boolean`, false when that model is not loaded, and the caller builds today's simple shape instead.

**What the old converter got wrong** (each needs a failing test on a small archive built in the test, not on the iOS files):
1. Dictionaries also come as `NS.key.0` / `NS.object.0`. Missed, so station and Fighter lost every texture.
2. Polygon elements (`primitiveType` 4) hold the vertex count of every polygon first, then the indices. Read as indices, so the Scout was scrambled.
3. Only the smallest mesh and one material were kept. Keep every visible mesh that has a material, one primitive per element, element i with material i.
4. Node transforms and skins were ignored. Bake the rest pose: weight * bone world * inverse bind * base bind.
5. Metal, roughness and occlusion were ignored, and every material got metal 0.8.

- [ ] **Step 1:** Converter: tests, then fix. Command line: input, output, `--max-texture` (default 2048). WebP textures (`EXT_texture_webp`). The station uses the PNG originals of its JPG textures. The source folder is an argument; no paths of this computer in the code.
- [ ] **Step 2:** Convert the four models. Expected parts: Scout 126288 + 12522 vertices, Fighter 3 meshes, Destroyer 7702 vertices, station 63792 vertices without its `Cube`. Merge equal vertices of the Scout and use 1024 textures there if no difference is visible: at most 3 MB for it, 13 MB for all four. Look at renders of old and new side by side.
- [ ] **Step 3:** `ModelLibrary`: `@babylonjs/loaders` at the version of `@babylonjs/core` (only the glTF part) is the one allowed new runtime dependency. Load each file once, then attach instances or clones that share geometry, materials and textures; disposing a ship must not dispose the shared ones. Loads in the background and never holds up the start: a ship that appears before its model is ready keeps the simple shape.
- [ ] **Step 4:** Use them. Scout and Destroyer at the size of the iOS scene; station at scale 0.5 as on iOS; Fighter with its own model (iOS shows the Scout), scaled to 10 wide. The nose is at -z, towards the player. Hit boxes do not change. The fly-in still scales from 0.1 to 1. Bound textures and shaders are compiled before the first ship appears, so the first fight does not stutter.
- [ ] **Step 5:** Metal needs something to reflect: a small environment made in code or stored in the repository, never from another server. It must not change the look of the stars, HUD or tunnel.
- [ ] **Step 6:** Journey `models`: all three ship types and the station show the real model (state from the `__uat` hook) with a screenshot of each in front and close up; with the model files blocked, the game starts and shows the simple shapes, without a page error. The object viewer shows the same models.
- [ ] **Step 7:** Measure and report: total download, frame time with 3 ships and with the station before and after, on the software renderer of the suite. Report it, do not guess at phones.
- [ ] **Step 8:** `.gitignore` lets exactly the four new files through; the old names stay ignored. README credits ZylonDefenders by jglasse as the source of models and sounds and says that it has no licence. Run everything, commit `feat: the detailed ships and station of the iOS game`.

### Task 15: Wishes of the owner after playing

Runs after Task 14 and before Task 13. These go beyond iOS where they say so.

- [ ] **Story text:** no letter moves once it is on the screen, and letters appear evenly. Average speed as before, 0.037 s per character.
- [ ] **Skipping:** a click, a tap or Enter skips the prologue, the 2 s after the end of a game, and the result screen. One press is one step; presses in the first 0.5 s after the end and of the result screen do not count. *Changed later: 1.5 s on the result screen, still 0.5 s right after the end.*
- [ ] **Credits:** `iOS Version Programmed and designed by Jeff Glasse`, then `Typescript port by Mark Mackelprang`.
- [ ] **Torpedoes** (beyond iOS): electricity for the player, fire for the enemy. Made in code, on game steps, soft in brightness.

### Task 13: Finish

**Files:**
- Modify: `README.md`, `archive/FUTURE_WORK.md`
- Delete: the unit tests that only repeat formulas, once a test of the real class covers the same rule

- [ ] **Step 1:** Run `npm run uat`, `-- --seed 42` and `-- --seed 99`. Expected: exit 0, no known failures.
- [ ] **Step 2:** Have a tester agent play missions 1 to 9 of `docs/uat/README.md` section 5 against `npx vite preview` for what needs no `__uat`, else the dev server. Each confirmed bug becomes a failing check, then a fix.
- [ ] **Step 3 (owner):** Try it on a real phone and with a real gamepad. The suite only simulates both.
- [ ] **Step 4:** Update the README's controls and difficulty order, and move D9 to `archive/FUTURE_WORK.md` with its open questions.
- [ ] **Step 5:** `gate full`, push, pull request, `gate publish`, and merge when everything is green (approved by the owner on 2026-12-22).

## Order

1 and 2 come first. 3, 4 and 5 follow in any order. 6 needs 5; 7 needs 6; 8 and 9 need 2; 10 needs 7; 11 needs 10; 12 needs 5; 14 needs 8, 11 and 12; 15 follows 14; 13 is last. After Task 6 the game is
correct to play; after Task 12 it is complete.
