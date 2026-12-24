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

## How to Play

The player's guide is a page next to the game: **https://mmackelprang.github.io/StarRaidersToo/guide.html**. It has a quick start, all controls and the rules, and only there are they explained.

Its text is in `guide.html`. The controls in it, and those in the help of the game (**H**), come from `src/input/Controls.ts`, the list that the game itself binds.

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
| `src/input/` | Controls (every key and button), Commands (what the player can do), InputManager (steering), JoystickController, TouchControls, KeyBindings, GamepadController |
| `src/audio/` | AudioManager, PhotonSoundPool, EngineSound, VoiceAnnouncer, SoundEffects |
| `src/ui/` | HudOverlay, ScannerDisplay, TacticalDisplay, AlertSystem, RaidLine, GalacticMap3D |
| `src/screens/` | MainMenu, PrologueScreen, GameOverScreen, FailureNotice |
| `src/guide/` | Script and style of the player's guide, `guide.html` |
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

## Credits

Based on *Star Raiders* by Doug Neubauer. iOS version (*Zylon Defenders*) by Jeff Glasse / Nine Industries. Music by Neon Insect. Special thanks to Lorenz Wiest for the [Star Raiders 6502 disassembly](https://github.com/lwiest/StarRaiders).

The models in `public/models` and the sounds in `public/audio` come from [ZylonDefenders](https://github.com/jglasse/ZylonDefenders) by jglasse, which has no licence. They belong to their authors.

## License

MIT, for the code. It does not cover the models and sounds of ZylonDefenders.
