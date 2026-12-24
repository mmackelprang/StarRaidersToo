# Star Raiders Too

A browser-based 3D space combat game ported from the iOS game *Zylon Defenders*, itself a tribute to the classic 1979 Atari *Star Raiders* by Doug Neubauer.

Defend the Zylon Empire against Humon invaders across a 128-sector galaxy. Warp between sectors, engage enemies with torpedoes, dock at starbases for repairs, and manage your ship's energy to survive.

**Play it in the browser: https://mmackelprang.github.io/StarRaidersToo/** Every merge to `main` updates it.

## Tech Stack

- **3D Engine**: [Babylon.js](https://www.babylonjs.com/) (TypeScript-first, closest to SceneKit)
- **HUD / UI**: HTML/CSS overlays on the 3D canvas
- **Audio**: Web Audio API
- **Input**: Touch joystick, keyboard (WASD/arrows), and Gamepad API
- **Build**: Vite + TypeScript (strict mode)
- **Tests**: Vitest for units, Playwright for user acceptance ([guide](docs/uat/README.md))

## Getting Started

Needs Node.js 18, 20, or 22 and later, as Vite 6 and Vitest 3 do.

```bash
npm install
npm run dev       # Start dev server at localhost:5173
npm run build     # Production build
npm run test      # Run all tests
npm run test:watch # Watch mode
npm run uat       # Play the game in a real browser and check it (needs: npx playwright install chromium)
```

## Controls

| Input | Action |
|-------|--------|
| **W / Up arrow** | Nose down, as with the stick of an aircraft. With INVERT AXIS ON: nose up |
| **S / Down arrow** | Nose up. With INVERT AXIS ON: nose down |
| **A, D / Left, Right arrow** | Turn left, right |
| **Space** | Fire torpedo |
| **0** to **9** | Set the speed |
| **+ / -** | One faster or slower |
| **F** | Raise or lower the shields |
| **V** | Toggle fore/aft view |
| **G** | Toggle galactic map |
| **T** | Toggle tactical display and scanner |
| **P** | Pause. Hiding the tab pauses too |
| **H** | Show or hide the list of keys |
| **F10** | Object viewer: a look at ships, station and torpedoes. **N** and **P** show the next and the previous one, arrows and **+ / -** move the camera, **F10** or **Escape** goes back |

On the galactic map:

| Input | Action |
|-------|--------|
| **Arrow keys**, slider, click | Choose the target sector |
| **ALPHA** to **DELTA**, **ALL** | Show one quarter of the galaxy, or all of it |
| **2D / 3D** | Swap the flat map and the disc. Drag the disc to turn it, zoom with the wheel |
| **Enter**, **ENGAGE WARP** | Warp there |

A click anywhere or **Enter** skips the prologue and goes on after the end of a game. Keys with Ctrl, Alt or Cmd are left to the browser.

Keys go by their position on a US keyboard. On some others **+** and **-** are elsewhere, but those of the number pad always work.

### Touch

A joystick steers, and pushing it up does the same as **W**. Buttons beside it fire, raise the shields, change the speed and the view, and open the map and the tactical display. **PAUSE** is at the top left. On the map, tap a sector, drag to turn the disc and pinch to zoom. A tap anywhere skips the prologue and goes on after the end.

### Gamepad (Standard mapping)

| Button | Action |
|--------|--------|
| Left Stick | Steer. Forward does the same as **W** |
| RT / A | Fire torpedo |
| LT | Toggle shields |
| B | Toggle fore/aft view |
| LB | Toggle galactic map |
| Start | Pause |

Joystick and touch buttons are hidden while a gamepad is connected.

A gamepad alone is not enough for a whole game, because it has the same buttons as on iOS. Speed, target, warp, the tactical display, and skipping the prologue or the result need a keyboard, a mouse or a finger. On a phone with a gamepad the buttons for speed and the tactical display are hidden too, so there it takes a keyboard, or the gamepad must be disconnected for a moment.

### Settings in the menu

| Button | Choices |
|--------|---------|
| Difficulty | Cadet, Pilot, Commander, Warrior, Zylon Lord, from easy to hard |
| PROLOGUE | ON tells the story before each game, OFF starts at once |
| INVERT AXIS | OFF: pushing up (**W**, joystick, gamepad) turns the nose down. ON: up |

The browser remembers them.

## Architecture

The game follows a screen-based flow managed by `ScreenManager`:

```
Main Menu -> Prologue (optional) -> Game -> Game Over -> Main Menu
```

### Core Systems

| Directory | Purpose |
|-----------|---------|
| `src/scene/` | Babylon.js scene setup, starfield, camera rig, warp effect, entity spawner |
| `src/entities/` | ZylonShip (player), HumonShip (enemy AI), ZylonStation, Torpedo |
| `src/combat/` | CombatManager, CollisionHandler, TorpedoPool |
| `src/galaxy/` | GalaxyMapModel (128 sectors), SectorGrid, FleetRaids |
| `src/input/` | Commands (what the player can do), InputManager (steering), JoystickController, TouchControls, KeyBindings, GamepadController |
| `src/audio/` | AudioManager, PhotonSoundPool, EngineSound, VoiceAnnouncer, SoundEffects |
| `src/ui/` | HudOverlay, ScannerDisplay, TacticalDisplay, AlertSystem, RaidLine, GalacticMap3D |
| `src/screens/` | MainMenu, PrologueScreen, GameOverScreen, FailureNotice |
| `src/models/` | ModelLibrary (the detailed ships and station), and simple shapes for as long as those are not there; TorpedoModel with its shader |
| `src/particles/` | ExplosionEffect, CloseUp, TorpedoTrail, GameParticles |
| `src/network/` | CompanionProtocol, WebSocketServer (stub), CommandRouter |
| `src/core/` | Constants, types, GameStateManager, RankCalculator, ScreenManager |

### Key Design Decisions

- **Ship at origin**: The player ship sits at the world origin. `SectorObjectsNode` rotates around it via quaternion multiplication to simulate steering — matching the iOS SceneKit paradigm.
- **Original models**: `public/models` holds the three Humon ships and the station of the iOS game as glTF files, 9 MB in all. They load in the background after the start. A ship that appears before that has a simple shape made of Babylon.js primitives, and keeps it. `python tools/scn2glb.py <file>.scn public/models/<name>.glb` makes them from the SceneKit files of ZylonDefenders (`HumonScout` with `--max-texture 1024`, `HumonFighter`, `HumonHunter` as `destroyer`, `zylonStation`). It needs Python 3 with numpy and Pillow, and so do its tests, which do not need the iOS files: `python -m unittest discover -s tools -p "test_scn2glb.py"`.
- **Integer division porting**: Swift integer division is ported as `Math.trunc(a / b)` applied per operand, not to the whole expression.
- **No other servers**: The game asks only the server it came from for files. It waits for the effects and voices under `LOADING 12 / 75`, never longer than 10 seconds without news; the music comes in the background.
- **Original sounds**: `public/audio` holds the sounds of the iOS game as MP3s. `python tools/port_audio.py check --source <ZylonDefenders/zylons>` compares them with the originals, and `convert` ports them again.

## Gameplay

- **5 difficulty levels**: Cadet, Pilot, Commander, Warrior, Zylon Lord
- **128-sector galaxy**: 4 quadrants (Alpha, Beta, Gamma, Delta), each with 32 sectors
- **Enemy types**: Scouts, fighters, and destroyers with zig-zag AI and homing torpedoes
- **Starbases**: Dock to repair shields and refuel energy
- **Raids**: Enemy fleets set out for your starbases. Orange rings on the map show which one and where the fleet is. Once it is next to the starbase a countdown begins, and only destroying the whole fleet in time saves the starbase
- **13 ranks**: From "Zylon Hero" (best) to "Galactic Cook" (worst), based on enemies defeated and difficulty
- **Energy management**: Shields, speed, and torpedoes all drain energy — balance aggression with survival

## Credits

Based on *Star Raiders* by Doug Neubauer. iOS version (*Zylon Defenders*) by Jeff Glasse / Nine Industries. Music by Neon Insect. Special thanks to Lorenz Wiest for the [Star Raiders 6502 disassembly](https://github.com/lwiest/StarRaiders).

The models in `public/models` and the sounds in `public/audio` come from [ZylonDefenders](https://github.com/jglasse/ZylonDefenders) by jglasse, which has no licence. They belong to their authors.

## License

MIT, for the code. It does not cover the models and sounds of ZylonDefenders.
