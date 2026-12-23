# Fleet Raids Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Enemy fleets set out for starbases, and the player has to stop them before a countdown ends.

**Architecture:** `FleetRaids` holds all rules and knows only the galaxy and where the player is. It counts steps of the game and reports events. `Game` turns the events into losses, sounds and displays. The two maps and one line of text only read its state.

**Tech Stack:** TypeScript strict, Babylon.js 7.54.3, Vitest 3, Playwright through `npm run uat`

**Spec:** `docs/superpowers/specs/2026-12-23-fleet-raids-design.md`

## Global Constraints

- The table of the spec, by difficulty 1 to 5: interval `4800 / difficulty` steps; countdown `45 s + ships × [15, 15, 12, 10, 10] s`; quiet `[120, 100, 80, 60, 45] s`; raids at once `[1, 1, 2, 2, 3]`; at most 4 ships in a raiding fleet.
- One attack at a time. Time is counted in steps of `GameClock`, never by the browser.
- God mode: raids go on, no starbase is lost.
- No new dependency, no request to another server.
- Flicker at most half of the limit of WCAG 2.3.1. Colour is never the only sign. Everything works by touch.
- Sectors are indexes 0 to 127, 16 in a row, and the map does not wrap around. `sectorQuadrant()` and `sectorQuadrantNumber()` take the index + 1.
- Comments say what the code cannot, in the style of the files around them.

## Review Focus

- The player chooses another target on the map during a warp: the fleet at the real destination must still wait. (Task 2)
- The last ship dies in the very step in which the countdown ends: one result, not both. (Task 1)
- The starbase falls in the second between arrival and its appearance, or during the repair: no ghost, no repair, no beam. (Task 2)
- The map is open while a fleet moves or a starbase falls: it shows that at once, and keeps target and quadrant. (Task 4)
- SHIELD FAILURE, the number of enemies and the raid line at the same time on a small phone: all can be read. (Task 3)

---

### Task 1: The rules

**Files:**
- Create: `src/galaxy/FleetRaids.ts`
- Modify: `src/galaxy/GalaxyMapModel.ts`
- Test: `tests/galaxy/FleetRaids.test.ts`, `tests/galaxy/GalaxyMapModel.test.ts`

**Interfaces:**
- Produces, in `GalaxyMapModel`: `moveFleet(from: number, to: number): void`. Moves `sectorType`, `enemyTypes` and `numberOfSectorObjects`. Throws unless `from` has enemies and `to` is empty.
- Produces, in `FleetRaids.ts`:

```ts
export interface Raid {
  /** Sector of the fleet now */
  readonly fleet: number;
  readonly starbase: number;
  /** Steps until the starbase falls, or null before the attack */
  readonly stepsLeft: number | null;
}
export interface RaidEvents {
  /** A raid began, moved, attacked or ended, so a map that shows them is out of date */
  onChanged(): void;
  onAttack(raid: Raid): void;
  /** The attack is over and the starbase stands */
  onSaved(raid: Raid): void;
  /** The galaxy has lost it already */
  onLost(raid: Raid): void;
}
/** Sectors that no fleet leaves or enters: that of the player, and the destination of a warp */
export type PlayerSectors = readonly number[];

export class FleetRaids {
  /** False: no raid begins by itself. For the tests in the browser */
  automatic: boolean;
  constructor(difficulty: number, galaxy: GalaxyMapModel, events: RaidEvents, random?: () => number);
  get raids(): readonly Raid[];
  get attack(): Raid | null;
  /** Once in every step of the game */
  update(player: PlayerSectors): void;
  /** Send this fleet to this starbase now, whatever the pace. For tests */
  begin(fleet: number, starbase: number): void;
  /** Forget all raids and the quiet time, without any event. For tests */
  clear(): void;
}
```

Decisions that the spec leaves open:
- Distance is the number of moves by a breadth-first search through empty sectors to a free neighbour of the starbase; 0 means it is there already. Of equal ways and starbases the lowest index wins, so that only the choice of the fleet is random.
- A fleet in one of the player's sectors is not chosen for a new raid.
- A blocked fleet counts as waiting because of the player if there would be a way without the player's sectors.
- The first move comes one interval after the raid began. A fleet that is there already begins its attack then.
- Order within a step: end raids whose fleet or starbase is gone; count down; move; begin. So a fleet destroyed in the last step before the end still saves the starbase, and nothing can be both saved and lost.
- Quiet time follows every attack, whether won or lost. A raid that is beaten before its attack causes none.

- [ ] **Step 1: Write the failing tests.** A helper `galaxyOf({ 0: 'starbase', 5: [0, 1] })` makes a galaxy with only these sectors. Each is a test of its own, with difficulty 1 unless named:
  - `moveFleet takes type and ships along and leaves nothing behind`; `moveFleet refuses an occupied sector`
  - `a raid begins after 4800 / difficulty steps` (each difficulty: none after interval − 1, one after interval)
  - `a fleet moves one sector per interval and attacks next to the starbase`: fleet 5, starbase 0, sectors after each interval 4, 3, 2, 1; `attack` is null until it is at 1
  - `the countdown is 45 s and more for each ship`: 1 ship at Novice 3600 steps; 3 at Novice 5400; 4 at Commander 5580; 4 at Lord 5100
  - `the starbase falls after exactly the countdown`: one step before it stands, then `onLost` once and its sector is empty, the fleet is still there
  - `all ships gone saves it, some do not`, through `galaxy.removeShip()`: `onSaved` once, and `stepsLeft` unchanged by a partial loss
  - `a fleet destroyed on its way ends the raid without onSaved`
  - `a fleet neither leaves nor enters a sector of the player`: held for 10 intervals the raid still exists; released, it moves on
  - `without a way it gives up after three intervals`
  - `it finds a way around other fleets, and never across the edge of the map` (fleet 16, starbase 15: not neighbours)
  - `fleets with 5 ships stay at home`; `a fleet 2 to 4 moves away is preferred to a nearer and a farther one`
  - `a fleet that is there from the start waits one interval`
  - `a second fleet waits for the end of the first attack and the quiet time` (Commander: 80 s)
  - `with starbasesAreSafe the countdown ends with onSaved, and the starbase stands`
  - `onChanged comes when a raid begins, moves, attacks and ends, and at no other time`
  - `automatic = false begins nothing, begin() still works`
  - `in 200 random galaxies at each difficulty, 20 minutes each`: the number of ships and starbases changes only by `onLost`; at most one attack; raids never above the limit; no starbase falls without `onAttack` at least 3300 steps before (one ship at Lord). Under 5 s in all, or fewer galaxies
- [ ] **Step 2:** `npx vitest run tests/galaxy` fails, because the module is missing.
- [ ] **Step 3:** Implement both. **Step 4:** the same command passes.
- [ ] **Step 5:** Commit `feat: rules of fleet raids`.

### Task 2: Raids in the game

**Files:**
- Modify: `src/Game.ts`, `src/combat/CombatManager.ts`, `src/audio/VoiceAnnouncer.ts`, `src/dev/uatHook.ts`
- Delete: `src/galaxy/TroopMovementManager.ts`, `tests/galaxy/TroopMovementManager.test.ts`
- Test: `tests/Raids.test.ts` (new, with `startGame()` as in `tests/Game.test.ts`), `tests/audio/VoiceAnnouncer.test.ts`, `tests/GodMode.test.ts`

**Interfaces:**
- Consumes: `FleetRaids`, `Raid` from Task 1
- Produces: `CombatManager.loseStation(): Vector3 | null` removes the starbase from the scene and returns where the player sees it; `VoiceAnnouncer.announceStationLost(sector: number)`; in the hook `setGalaxy()` also calls `clear()` and sets `automatic = false`, `beginRaid(fleet, starbase)`, and in `snapshot()` `raids: { fleet, starbase, secondsLeft }[]`

Decisions:
- `Game` keeps the destination of a warp in a field of its own, from `startWarp()` to `arrive()`. `ship.targetSectorNumber` may change during a warp.
- `raids.update()` stands where `troopMovement.update()` was, before `checkForGameEnd()`.
- On a loss: `checkForGameEnd()` first, and nothing else if the game is over. If the player is there: `explosions.station()`, the sound of an explosion and `entitySpawner.loseStation()`, whose `Repairs aborted` stays as it is. Never `badIdea`.
- `announceStationLost()` plays `alphaStationDestroyed` and so on. It waits for the end of another message, as the strength of the shields does, and comes before it.
- Update the comments on god mode in `Game.ts` and `GalaxyMapModel.ts`: raids go on in it.

- [ ] **Step 1: Write the failing tests:** `a raid that nobody stops takes the starbase, and the voice names its quadrant`; `the last starbase lost far away ends the game`, with the cause `allStationsDestroyed`; `whoever warps to a fleet finds it there, also after choosing another target during the warp`; `killing the fleet in its sector saves the starbase`; `a starbase that falls during the repair explodes, and repairs nothing`, without `badIdea`; `a starbase that falls between arrival and its appearance never appears`; `a pause stops the countdown`; `it runs on during a warp and on the map`; `in god mode the starbase stands after the countdown`
- [ ] **Step 2:** They fail. **Step 3:** Implement. **Step 4:** `npx vitest run tests/Raids.test.ts tests/audio tests/GodMode.test.ts tests/Game.test.ts` passes, then `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: raids take starbases`.

### Task 3: The line that tells of an attack

**Files:**
- Create: `src/ui/RaidLine.ts`; Test: `tests/ui/RaidLine.test.ts`
- Modify: `src/Game.ts`, `src/ui/layout.css`

**Interfaces:**
- Consumes: `Raid`, `FleetRaids.attack`
- Produces: `class RaidLine { constructor(parent: HTMLElement); show(attack: Raid | null): void; tell(result: 'saved' | 'lost', starbase: number): void; update(): void; covered: boolean; dispose(): void }` and `sectorLabel(sector: number): string` in `SectorGrid.ts`, for example `GAMMA 7`

Exact texts, with the time as `m:ss`, rounded up:
- `STARBASE GAMMA 7 UNDER ATTACK FROM GAMMA 8   1:30`
- `STARBASE GAMMA 7 IS SAFE` and `STARBASE GAMMA 7 DESTROYED`, for 4 seconds of the game

Decisions: it lies above the map (z-index over 50) and below PAUSED and the final flash. It never blinks. From 15 s on it is red, and `!` stands in front of the time, so that colour is not the only sign. On a narrow screen it may break into two lines. `alert` sounds once with `onAttack`, quieter while the voice speaks, as in `AlertSystem`. It is hidden in the object viewer and gone at the end of the game. A result gives way to a new attack.

- [ ] **Step 1: Write the failing tests:** each text; `1:30` at 5400 steps and `1:30` at 5341, `1:29` at 5340; red and `!` from `0:15`; a result lasts 240 steps; a new attack replaces it; in the game one `alert` for each attack, and SHIELD FAILURE is still shown beside it.
- [ ] **Step 2:** They fail. **Step 3:** Implement. **Step 4:** They pass.
- [ ] **Step 5:** Commit `feat: tell the player of an attack`.

### Task 4: Raids on both maps

**Files:**
- Modify: `src/ui/ClassicMapRenderer.ts`, `src/ui/GalacticMap3D.ts`, `src/ui/GalacticMapOverlay.ts`, `src/ui/mapColours.ts`, `src/Game.ts`
- Test: `tests/ui/` beside the tests of the two maps

**Interfaces:**
- Consumes: `readonly Raid[]`
- Produces: `updateDisplay(galaxy, shipSector, targetSector, raids: readonly Raid[])` in the overlay and the flat map; `raids` as the last argument of `GalacticMap3D.update()`; `MAP_COLOURS.raid = '#ffaa00'`

Decisions: a raiding fleet and its starbase each get a ring in the colour of raids: thin and dashed on the way, thick and closed during the attack. Shape tells them apart, not only colour. Rings do not pulse. They keep the marks of ship and target readable. `Game` calls `updateGalacticMap()` on `onChanged`, if the map is open.

- [ ] **Step 1: Write the failing tests:** rings at both sectors on each map, dashed before and closed during the attack, none after it; an open map follows a move at once and keeps target and chosen quadrant.
- [ ] **Step 2:** They fail. **Step 3:** Implement. **Step 4:** They pass, with `npx tsc --noEmit`.
- [ ] **Step 5:** Commit `feat: raids on the galactic maps`.

### Task 5: Play it, and tell about it

**Files:**
- Create: `uat/journeys/raid.mjs`, `uat/journeys/raid-lost.mjs`, `uat/journeys/raid-touch.mjs`
- Modify: `uat/driver.mjs` (`beginRaid`), `docs/uat/README.md`, `README.md`, `src/ui/HelpOverlay.ts`, `archive/FUTURE_WORK.md`

- [ ] **Step 1:** `raid`: a fleet of one scout two sectors from a starbase at Lord; the map marks it; it attacks; the line names both sectors, also over both maps; warp there, destroy it, `IS SAFE`. A second one is destroyed on its way, and no line comes.
- [ ] **Step 2:** `raid-lost`: ignored, it takes a starbase and the voice says so; then the same in god mode, where the starbase stands; then the last starbase, and the result names the cause.
- [ ] **Step 3:** `raid-touch`: 667 × 375 and 375 × 667 with SHIELD FAILURE and enemies: no two texts overlap and none leaves the screen, in flight and over the map.
- [ ] **Step 4:** Look at the screenshots of all three. Check that `random-play` runs with raids, which begin by themselves there.
- [ ] **Step 5:** Docs: the rules in `docs/uat/README.md`, one line in the help and the README, fleets and sieges out of `archive/FUTURE_WORK.md`. Commit `test: play the raids`.
- [ ] **Step 6:** `gate full`, and after it, not beside it, `npm run uat -- --jobs 3`. Both green. One independent review, then a pull request.
- [ ] **Step 7:** The owner plays Novice and one harder level, and the table is tuned from that.
