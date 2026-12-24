# UAT guide

How to check that Star Raiders Too works, by script and by playing. Written for an agent; people can use it too.

Judge the game against the iOS game *Zylon Defenders*, not against the code of this port and not against
the Atari original. Its source is <https://github.com/jglasse/ZylonDefenders> (locally `../zylondefenders/zylons/`).
Function names below, such as `turnShip()`, are from its `ZylonGameViewController.swift` unless another file is named.
Where iOS itself is broken or unfinished, the
[plan](../superpowers/plans/2026-12-22-finish-the-port.md) says what we want instead.

## 1. Run the suite

```bash
npx playwright install chromium       # once
npm run uat                           # everything, about 3 and a half minutes
npm run uat -- --only warp,kill       # some journeys
npm run uat -- --seed 42              # other randomness (default 7)
npm run uat -- --jobs 2               # fewer pages at once, for a small computer (default 6)
npm run uat -- --browsers 1           # all pages in one browser (default 3)
```

The suite starts its own server on a free port. Do not pipe it: read the exit code, then
`uat/results/report.md` and the screenshots next to it. Its first table also counts taps that the driver had to repeat, because the browser lost them. It lists
what Chrome warns about in WebGL, such as a slow way to draw; a call of WebGL that failed fails the journey. Do not run it twice at once in one folder, because
both runs write to `uat/results/`. Every run first deletes the old results.

| Exit code | Meaning |
|---|---|
| 0 | Everything passed, **apart from known failures**. Read the report before calling the game correct |
| 1 | Something needs attention |
| 2 | The suite could not run, a browser crashed, or a journey could not load its page. This is no verdict on the game: neither green nor red. The console says why. If journeys were played, the report has their results, and a failure in it still counts |

| Result | Meaning | What to do |
|---|---|---|
| pass | Every check passed | - |
| known failure | Only checks listed in `uat/known-failures.mjs` failed | - |
| unexpected pass | A listed check passes now | Remove its entry, in the change that fixed it |
| not checked | Something could not be checked | Find out why. Never report it as a pass |
| fail | A check failed | Section 6 |
| error | The journey stopped early | The game threw or hung, or the journey is broken |
| not run | The browser got no connection to the test server for the page or one of its scripts, so there was no game to check. Or the browser crashed or gave no page | Run the suite again. If it comes back, open `uat/results/net-log-1.json` (one for each browser) in <https://netlog-viewer.appspot.com>: Chrome's network log, kept only in this case |

Always read "This suite does not check" at the end of the report, and look at the screenshots: the suite
knows that something was drawn, not that it looks right.

Six pages play at once, two in each of three browsers: all pages of one browser are drawn by one process, and that was what the
suite waited for. The longest journeys come first; a journey that takes more than about 25 seconds says so with `slow`, in seconds.
Ten pages in one browser have crashed it.

## 2. Check the sound files

```bash
python -m unittest discover -s tools                                   # this tool, and the one that makes the models (needs Pillow)
python tools/port_audio.py check --source ../zylondefenders/zylons     # our MP3s against the originals
```

Needs ffmpeg, ffprobe and numpy. Exit code 0 means every original has an MP3 with the same length, loudness and
waveform, left and right; 1 means some differ; 2 means nothing was compared. `convert` instead of `check` repairs what
differs. The suite's `volumes` journey checks how loud the game plays them. Neither knows whether the *right* sound
plays at the right moment in every case, or how it feels, so somebody has to listen.

## 3. Play live

Start a server on a port nobody uses and open it with `?uat`:

```bash
npx vite --port 3417 --strictPort     # then open http://localhost:3417/?uat
```

`window.__uat` exists only with `?uat` and only on the dev server, not in any build.

| Call | Effect |
|---|---|
| `__uat.snapshot()` | The game in plain values: view, energy, shields, sector, enemies, torpedoes, galaxy and so on |
| `__uat.setShip({ energyStore: 50 })` | Set fields of `ZylonShip` |
| `__uat.setGalaxy({ 65: [0, 2], 70: 'starbase' })` | Lay out the whole galaxy. 0 scout, 1 fighter, 2 destroyer. Sectors left out are empty. From then on no raid begins by itself. Call it before the map is opened, or old rings stay |
| `__uat.beginRaid(72, 70)` | Send the fleet in sector 72 to the starbase in 70. It moves and attacks at the pace of the game. `snapshot().raids` tells how far it is |
| `__uat.holdEnemy(0, [0, 0, -40])` | Put an enemy at a place, as the player sees it: x right, y up, **negative z is ahead**. It no longer flies or shoots by itself, but the ship's speed still brings it closer: use speed 0 to keep it there |
| `__uat.orderEnemyToFire(0)` | That enemy fires in the next frame |

Use these to get somewhere quickly, never to produce the behaviour you are judging. A galaxy without an enemy or
without a starbase ends the game at once.

Sectors count from 0 to 127 in the code. Players see Alpha, Beta, Gamma and Delta, each 1 to 32: 65 is Gamma 2.

## 4. What correct play looks like

**Menu.** Difficulty goes Cadet, Pilot, Commander, Warrior, Zylon Lord. Buttons beep, music (`dreadnaught`) plays after the
first click, credits change. Settings survive a reload. (`MainMenuViewController.swift`)

**Player's guide.** HOW TO PLAY in the top right corner of the menu, HOW TO PLAY in a pause (but not over the map), and F1 in both and in
flight open it over the game, which pauses. BACK TO GAME, F1, Escape and the back button of the browser close it. The game is still
paused then, and the guide opens the next time where it was left. By itself it is the page `guide.html`, where PLAY leads to the game.
Its quick start comes first. Every control in it exists, because it comes from the list that the game binds. It can be read on a phone, and it says
nothing about god mode. (Not on iOS. Journeys `guide` and `guide-touch`)

**Prologue.** Eleven messages typed with a rattle (`wopr`) over music (`zylonHope`). SKIP appears after about 3 seconds.
(`PrologueViewController.swift`) Unlike on iOS, no letter moves once it is there, because the space of the whole text is kept from the
start, and each letter fades in within 0.1 seconds, unless the player wants less motion.

**Loading.** LOADING 12 / 75 on black until the effects and voices are there, so usually only for a moment and only for the first
game. Not for the music. A file that is missing, or that does not come for 10 seconds, is named in the console, and the game starts
without it. No file comes from another server. (Not on iOS)

**A game that cannot start.** Without WebGL the screen says that the game needs it, and for any other error that the game could not start.
A click, a tap or Enter leads back to the menu. (Not on iOS. Journey `no-webgl`)

**Flying.** Turning right moves everything on the screen to the left. W and up arrow move the view **up**. Speed 0 to 9; stars
stream towards you, faster at higher speed, in whatever direction you turned (`updateStars()`). Flying
at enemies brings the ship closer to them, the faster the sooner, also while they fly a maneuver. They give way at about 20 units, and one
behind the ship keeps up with it (`GAIN` in `src/combat/CombatManager.ts`). On iOS a maneuver ends at the place chosen at its start, whatever
the ship does (`SCNAction.move(to:)` in `HumonShip.swift`), so speed hardly counts there. Changing the speed makes no beep, unlike on iOS.

**Energy.** 10000 at the start. One point goes every 60 frames as Cadet, every 20 with shields; higher speed and difficulty cost
more (`ZylonShip.swift`). Below 1 the game is over.

**Torpedoes.** Space fires from the left and right in turn, each for 5 energy times the difficulty (1 to 5). At most 6 minus the
difficulty are in flight, and 2 fewer in the aft view, but always one. Another one gives only the failure sound. In the aft view they fly
backwards. (`fireTorp()`)
The player's are balls of electricity: white-hot, cyan, with arcs that flicker around them. Those of enemies are balls of fire, whose
orange-red flames lick backwards. No two look the same. In the viewer both change more slowly, because there they can fill the height
of the screen without end: neither may flash more than three times a second in an area that is not safe (`uat/lib/flicker.mjs`).
When several enemy torpedoes hit within about a second, the flames of each one after the first are smaller, for the same reason
(`src/combat/TorpedoPool.ts`). (Not on iOS, where they are plain spheres of the same size)

**Enemies.** They appear ahead one second after arrival and grow for 1.5 seconds. From the first frame, while still growing, they
weave and count down to their first shot. Their torpedoes home in on you.
A hit destroys one with an explosion, and the galaxy has one ship less. After the last one SECTOR CLEARED appears.
From a distance an explosion is bright. Sparks near the ship are dim and small, and right at the window they vanish: they must not flash
more than three times a second in an area that is not safe. That begins farther away at a high speed, in a turn and when several explode,
and with reduced motion (`src/particles/CloseUp.ts`; not on iOS).

**Shapes.** Scout, Destroyer and station are the models of iOS. The Fighter has the model that iOS has for it but never shows: there it
looks like a Scout. All show the player their nose; on iOS the Scout lies on its face, because its file has another axis for up. The models
come in the background (`src/models/ModelLibrary.ts`). A ship or station that appears earlier has a simple shape, red or blue-grey, and
keeps it until it is gone. Without the files everything has simple shapes, and the console names them. The hit boxes are the same for both.

**Shields (F).** Blue tint while up. A hit flashes them, bursts into blue sparks where the torpedo came from
(iOS has `zylonSurvivableBoom()` for that, but never calls it), and takes 5 times the difficulty off their strength (`zylonShipHitBy()`),
and the voice says what is left (iOS has the files, but never plays them). At 0: SHIELD FAILURE!, blinking until a warp, with `alert` once (on iOS every 2 seconds),
 and they are destroyed until a starbase repairs them. A hit without shields ends the game.

**Galactic map (G).** Quadrant buttons, slider, click or arrow keys choose the target; Enter or ENGAGE WARP goes there.
A warp costs the distance in sectors times the difficulty; one to the own sector is refused with `torpedo_fail`. The game
goes on behind the map: shields still work there, but not fire, speed, view and steering. The quadrant buttons and ALL only speak, without a beep (on iOS the
quadrants also beep).
It opens as the disc of iOS (`GalaxyMapDisplay.swift`), and 2D swaps it for the flat grid, with the same target, quadrant and colours.
The game remembers the choice until it ends. Alpha is the outer arc, in front, and column 1 is on the left. Dragging turns it a
degree per pixel, so that the near side follows the finger, and tilts it a little; pinching or the wheel zooms from 0.75 to 1.2.
A tap chooses the enemy or starbase there, up to 12 px beside it, or else the sector that is seen there. Sectors behind others can be tapped after a
quadrant button, which takes the other quadrants away.

**Raids.** (Not on iOS, where `updateHumonTroopMovements()` only counts. The [design](../superpowers/specs/2026-12-23-fleet-raids-design.md) has
all rules, `src/galaxy/FleetRaids.ts` the numbers. Journeys `raid`, `raid-lost` and `raid-touch`)
- A fleet of at most 4 ships sets out for the nearest starbase and moves one sector at a time, up, down, left or right. Only the map shows it: a dashed orange
  ring around the fleet and one around the starbase. They follow the fleet while the map is open.
- Next to the starbase it attacks. `alert` sounds once, the rings are thicker and closed, and a line at the top says
  STARBASE GAMMA 7 UNDER ATTACK FROM GAMMA 8 and the time left, in flight and over the map. In the last 15 seconds it is red with a `!`. It never blinks.
- The second sector is where to go: a fleet does not leave the sector of the player, nor the one to which the player is warping. All its ships must be
  destroyed. Then STARBASE GAMMA 7 IS SAFE stays for 4 seconds. A fleet that is destroyed on its way ends the raid without a word.
- Otherwise the starbase is gone when the countdown ends, also if the player is there or fights that very fleet. The voice names its quadrant, and the line says DESTROYED
  for 4 seconds. The last starbase ends the game at once.
- The countdown stops only in a pause and in the object viewer. There is one attack at a time, and a quiet time after it.

| | Cadet | Pilot | Commander | Warrior | Zylon Lord |
|---|---|---|---|---|---|
| Seconds between two moves, and until the first raid | 80 | 40 | 27 | 20 | 16 |
| Countdown in seconds: 45, and for each ship | 15 | 15 | 12 | 10 | 10 |
| Quiet seconds after an attack | 120 | 100 | 80 | 60 | 45 |
| Raids at once | 1 | 1 | 2 | 2 | 3 |

**Touch.** On a touch screen there are buttons beside the joystick. Each acts once, when the finger comes down, and does and
sounds what its key does. PAUSE is top left, also on the map, and turns into RESUME, which everyone gets, also with a mouse or
a gamepad. Buttons and joystick are gone on the map, in the object viewer, after the end and while a gamepad is connected.
The journey `touch-layout` checks 667 x 375, 844 x 390, 1024 x 768 and 390 x 844, with and without a notch: nothing overlaps.
In flight it also checks 320 x 568, 360 x 640, 568 x 320 and 640 x 360, where the tactical display is smaller and PAUSE may be beside the scanner.
The journey `raid-touch` checks the line about an attack, with the longest names, at 667 x 375, 375 x 667, 568 x 320 and 375 x 553.

**Texts on a phone.** The journey `touch-screens` goes from the menu through the prologue to the end screen and back by touch, and
checks each of these screens at the same sizes: letters of at least 14 px, buttons of at least 44 px, nothing cut off. The
prologue scrolls by itself while it is typed, and by finger; help scrolls too. In a desktop window from 1280 x 720 on, letters and
buttons follow the width of the window as before (`src/ui/layout.css`).

**Warp.** Speed 9 and a tunnel for 6 seconds, no steering and no firing. Blue and white streaks rush past inside the tunnel, unless the player
wants less motion (`src/scene/WarpStreaks.ts`; not on iOS). Then the voice names the sector as the HUD does:
"entering sector, gamma, zero, two" (`enterSector()`).

**Starbase.** Straight ahead and upright, speed 0. "Standby for repairs" after 2 seconds, typed with a rattle, a beam in red and blue after
3.25, and after 8 "Repairs completed" with full energy and shields. After 12 message and beam are gone (`populateSector()`).
Turning away changes nothing. Warping away ends it without a repair. So does shooting the station: "Repairs aborted" with an
`alert`. That also loses the station for good, and the voice calls it a bad idea.

**Flashes.** Those of the shields and of the end together are never more than three in one second (`FlashLimit.ts`). Under heavy
fire some hits do not flash. With reduced motion each is one soft change. The journey `page-flicker` films them together with torpedoes and an explosion.

**Tactical display (T).** Heading, shields, energy, enemies, distance of the nearest one, and a scanner with a dot for each: red if it is
on the screen, yellow if not (`Scanner.swift`). Ahead is up, in the aft view too. A starbase is a blue diamond (not on iOS). Both are hidden during a warp
and behind the map, and come back afterwards.

**Pause (P).** Everything stands still, sound too, and PAUSED is shown, until P is pressed again, or RESUME, or Start on a gamepad. Only these and H work meanwhile.
Hiding the tab pauses as well, and the game stays paused when the tab is shown again. Outside a game a hidden tab only stops the sound,
which then goes on by itself. The game never pauses after its end. (`pauseGame()`)

**Object viewer (F10).** The three ships, the station and both torpedoes, one at a time, on black. The game stands still, only the
torpedoes shown here go on burning, and nothing of it
is in the picture, neither HUD nor shield tint. The arrows move the camera, + and - the distance. F10 or Escape goes back. During a
warp, or with the map or the help open, F10 gives only the failure sound. (Not on iOS)

**Speed.** All times and frame counts above are game time: 60 steps a second on every display. Below 12 frames a second the game slows
down instead of jumping ahead.

**The end.** No enemies left is a victory; no starbases, no energy or a hit without shields is a defeat, with a last
explosion. The screen flashes white four times (`finalFlash()`), or fades once with reduced motion. After 2 seconds the
result is typed with a rank, which is called posthumous only if the ship was destroyed (on iOS always). RETURN TO BASE appears after 6 seconds, and a new game starts clean.

**Going on.** A click or a tap anywhere, or Enter, goes one screen on: from the prologue to the game, from the 2 seconds after the end
to the result, and from the result to the menu. While the result is typed, the first press shows all of it, and the next one leaves.
Not in the first half second after the end, nor by a press less than half a second after another on the result,
because the player may still be firing, nor by a held key, a finger that scrolls, or a press that began on the screen before. In the menu Enter does only
what it does to a button. (Not on iOS. Journeys `skipping` and `skipping-touch`)

**God mode.** Hidden: neither the help, nor the main README, nor the player's guide, nor any text of the game may name it. (Not on iOS. Journeys `god-mode` and
`god-mode-flicker`)
- Type Z Y L O N within 3 seconds, or tap the scanner five times, which needs the tactical display. The same again ends it. It works in
  a pause too, and every game starts without it. A voice says something about an improbability drive, or at the end about a governor, and
  while it is on there is a small diamond at the end of the HUD line. In a pause the voice waits until the game goes on.
- Hits are heard, and flash the shields if they are up, but cost nothing. Energy never falls. No starbase can be lost, not even by the
  player's own torpedoes, which vanish in it, nor by a raid: when the countdown ends, the line says that it is safe. So the game can only be won. What was lost before stays lost.
- Every enemy in the view has a square with its distance. For every other one there is an arrow at the edge, on the side to which the
  view must turn: for one above, the nose goes up, which is S or down arrow, as with a flight stick. In the aft view that is W. Several
  arrows move apart. Under the arrows are neither buttons nor displays (`.enemy-arrows` in `src/ui/layout.css`),
  and on a low upright screen they stay above the crosshairs, except below the line about an attack, where they need the room around them. An arrow over the square of an enemy has no number.
- A torpedo follows the enemy in the view that is nearest to the crosshairs when it is fired, and a diamond in the square or arrow of
  that enemy says so. Quick shots share out. If its enemy is gone it takes the next one in front of it, or flies straight on
  (`src/combat/Homing.ts`). Without an enemy in the view it flies straight. How many may be in flight stays the same.

**Unfinished on iOS too, so not a bug:** damage to single systems.

## 5. Exploration missions

Pick two or three, about 10 minutes each. Look at the screen, not only at `snapshot()`. Watch the browser console
throughout. Vary the difficulty.

1. **Combat.** Clear a sector with three enemies. Turn a lot. Do hits land where you aim? Fight in the aft view too.
2. **Warp.** Go near and far, to sectors 0 and 127, and to your own sector. Press every key during the warp.
3. **Starbase.** Wait for the repair, leave early, shoot it, and shoot it during the repair.
4. **Shields.** Lose them completely, then try to raise them. Raise and lower them quickly while under fire.
5. **Energy.** Run out in flight, during a warp, by firing, and with the map open.
6. **Odd keys.** Hold keys, press opposite arrows, open map, help, tactical display and object viewer on top of each other.
7. **Window.** Resize, zoom, a narrow and a tall window, a phone turned sideways.
8. **Tabs.** Hold an arrow key and switch tabs, come back after some minutes, in flight and during a warp.
9. **Again and again.** Play several games without reloading. Does anything get faster, louder or doubled?
10. **Raids.** Save a starbase, and let one fall. Stop a fleet on its way. Is there time to get there, and is it exciting? Try the lowest and a high difficulty.
11. **Gamepad**, if there is one: every button, and unplug it while steering.

## 6. Judge and report a bug

1. Reproduce it from a fresh page.
2. Find the behaviour in the Swift source. If iOS does the same, say so: it is a question of design, not a porting bug.
3. Check `uat/known-failures.mjs` and the plan. It may be known.
4. Report it:

```
Title:      what goes wrong, in one line
Severity:   blocks play / wrong rule / cosmetic
Seed:       and difficulty
Steps:      numbered, from the menu, including any __uat call
Expected:   with the Swift function
Actual:     with values from snapshot()
Screenshot: file
```

If you cannot reproduce it, say so and report what you saw. If you could not check something, say that too.

**A confirmed bug becomes a failing journey or unit test before it is fixed.** Until the fix lands, list the check in
`uat/known-failures.mjs` with the reason.

## 7. Write a journey

A file in `uat/journeys/` exports `name` and `run(game)`, and `context` for a special device. `uat/driver.mjs` documents
what `game` offers.

- Act with `press`, `hold` and `click`. Use `setShip`, `setGalaxy`, `beginRaid` and `holdEnemy` only to arrange the situation.
- The clock stands still between calls. `step(steps)`, `wait(seconds)` and `until(condition, steps)` move it. A step is 1/60 s of the
  game, and exactly so many are played. Nothing jumps ahead: the game would drop the time.
- Give every check its own label that states the correct behaviour, and pass what was seen as the last argument.
- If a check cannot run, call `cannotCheck` with the reason or with the label of the check that blocks it.
- `sounds()` returns the sound files started since the last call.
- Break the game on purpose once, and see the journey fail.
