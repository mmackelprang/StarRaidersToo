# Future Work — StarRaidersToo

This document tracks all known gaps between the original iOS Zylon Defenders game and this TypeScript/Babylon.js port, with implementation plans for closing each gap.

---

## 1. Converting iOS 3D Models (.scn) to Web-Ready Format

Done for the three ships and the station: `tools/scn2glb.py` reads the SceneKit files directly, and `public/models` holds the
results. See "Original models" in the README. Not converted: `galacticmap.scn` and `Scanner.scn`, which the game draws in code,
and `meteor_NM_7366.scn`, which iOS does not use.

---

## 2. Feature Gap Analysis

### 2.1 Gameplay Mechanics

#### Troop Movement & Station Siege (HIGH PRIORITY)
- **iOS**: Humon forces advance between sectors every `4800/difficulty` frames. When all 4 sectors adjacent to a starbase are enemy-occupied, a siege begins. After N update cycles, the starbase is destroyed. This creates strategic time pressure.
- **TS Status**: Framework exists (`TroopMovementManager.ts`). Timing interval calculated, siege detection checks adjacency, `siegedStations` array maintained. But **no actual movement logic** and **no destruction timer**.
- **Files**: `src/galaxy/TroopMovementManager.ts`

#### Ship System Damage Cascade (MEDIUM PRIORITY)
- **iOS**: Hull, engine, scanner, and shield subsystems degrade through Functional → Damaged → Severely Damaged → Destroyed states. Damage affects gameplay: engine damage reduces max speed, scanner damage degrades radar, hull damage triggers warnings.
- **TS Status**: `ShipSystems` interface with all 6 subsystems defined in `types.ts`. `ZylonShip.ts` tracks states. `CombatManager.ts` sets damage states on hits. But **damage has zero gameplay effect** — it's dead code. Only shield strength actually matters.
- **Files**: `src/entities/ZylonShip.ts`, `src/combat/CombatManager.ts`, `src/types.ts`

#### Fighter Ship Type (LOW PRIORITY)
- **iOS**: Three enemy classes — Scout, Fighter, Destroyer — with different stats and potentially different behaviors.
- **TS Status**: `ShipType.Fighter` enum exists (value 1) but `HumonShip.ts` only checks for `Destroyer`, and Fighter falls through to the Scout model. No `HumonFighterModel.ts` exists. No distinct AI or stats for fighters.
- **Files**: `src/entities/HumonShip.ts`, `src/types.ts`

#### Pause System (DONE)
- **iOS**: Pauses scene rendering and physics with a restart button overlay.
- **TS Status**: P pauses, and so does hiding the tab. `GameClock` stops with it, and the sound too. No restart button.
- **Files**: `src/Game.ts`, `src/core/GameClock.ts`, `src/ui/PauseOverlay.ts`

### 2.2 Audio

#### Damage Report Voice Clips (MEDIUM PRIORITY)
- **iOS**: When ship systems take damage, the computer voice plays contextual clips (e.g., "Inner hull failure", "Grid warp governor malfunction", "Plasma manifold failure").
- **TS Status**: All 11 damage report audio files are converted and loaded in the audio manifest:
  `babelfishCircuitFailure`, `empathyCircuitDamaged`, `genderIdentityEnforcement`, `gridCoreFailureImminent`, `gridwarpGovernorMalfunction`, `innerHullFailure`, `outerHullFailure`, `plasmaManifoldFailure`, `proximateImprobabilityDriveDetected`, `ReallyreallyBad`, `viralIntrusionDetected`
  But **no method calls them** — they are loaded and orphaned.
- **Files**: `src/audio/SoundEffects.ts`, `src/audio/AudioPreloader.ts`

#### Shield Percentage Voice (MEDIUM PRIORITY)
- **iOS**: When shields take a hit, the computer announces "Shields [percentage] percent" or "Shields failure".
- **TS Status**: `VoiceAnnouncer.announceShields(percentage)` is **fully implemented** — rounds to nearest 10%, plays the correct clip sequence. But it is **never called** from `Game.ts` or `CombatManager.ts`. Pure dead code.
- **Files**: `src/audio/VoiceAnnouncer.ts`, `src/Game.ts`

#### Full Sector Name Voice Clips (LOW PRIORITY)
- **iOS**: Uses full sector name clips (`AlphaSector`, `BetaSector`, etc.) for rich announcements.
- **TS Status**: Full clips available but the current announcer uses shorter `alpha`/`beta`/`gamma`/`delta` clips instead. Functional but less polished.
- **Files**: `src/audio/VoiceAnnouncer.ts`

### 2.3 Visual Effects

#### 3D Models (PARTIALLY ADDRESSED)
- **iOS**: High-poly meshes with UV-mapped PBR textures (BaseColor, Normal, Metallic, Roughness, AO, Emissive, Height maps). Models are 419KB–7.1MB .scn files.
- **TS Status**: Upgraded from flat-color primitives to PBR procedural geometry (Scout: 21 primitives, Destroyer: 27, Station: 45). Recognizable silhouettes with metallic/emissive materials. Still missing organic detail, panel lines, and surface wear from UV textures.
- **Resolution**: See Section 1 (Model Conversion) above.

#### Repair Beam Visual (MEDIUM PRIORITY)
- **iOS**: Animated additive-blend beam from station to player ship during repair sequence. Visible 3D effect with glow.
- **TS Status**: Repair is audio + state change only. `EntitySpawner.ts` calls `ship.repair()` after an 8-second delay. **No visual beam whatsoever.**
- **Files**: `src/entities/ZylonStation.ts`, `src/entities/EntitySpawner.ts`

#### Scanner Gaussian Blur (LOW PRIORITY)
- **iOS**: Scan beam has a gaussian blur filter (radius 5) for a soft glow effect.
- **TS Status**: Plain canvas rendering with a semi-transparent green line. No blur or glow.
- **Files**: `src/ui/ScannerDisplay.ts`

#### Crosshair Texture (LOW PRIORITY)
- **iOS**: Uses a textured sprite (`xenonHUD.png`) for the targeting reticle.
- **TS Status**: DOM-based green crosshair lines. Functional but less detailed.
- **Files**: `src/ui/HudOverlay.ts`

### 2.4 Companion Controller / Networking

#### WebSocket Companion App (LOW PRIORITY)
- **iOS**: Multipeer Connectivity framework (`MCController.swift`) for local network companion device control. Service type "zylons".
- **TS Status**: `CompanionProtocol.ts` parses commands, `CommandRouter.ts` routes them, `WebSocketServer.ts` is a stub with `simulateCommand()`. Three commands (Abort, Attack, Tac) are parsed but not routed. No actual WebSocket server runs.
- **Files**: `src/network/CompanionProtocol.ts`, `src/network/WebSocketServer.ts`, `src/network/CommandRouter.ts`

### 2.5 UI Polish

#### MFi / Extended Gamepad (DONE)
- **iOS**: GCExtendedGamepad support with thumbstick, triggers, shoulder buttons.
- **TS Status**: Implemented via standard Gamepad API in `GamepadController.ts`. Left stick steering, A/RT fire, LT shields, B view toggle, LB map.

#### Telemetry WOPR Sound (LOW PRIORITY)
- **iOS**: Typewriter-style WOPR sound effect plays during telemetry text display (each character triggers a subtle click/beep).
- **TS Status**: `TelemetryAudio.ts` exists as a framework but the per-character WOPR beep is not wired to the prologue or game-over typewriter displays.
- **Files**: `src/audio/TelemetryAudio.ts`, `src/screens/PrologueScreen.ts`, `src/ui/GameOverScreen.ts`

---

## 3. Implementation Plan

### Phase 1: Wire Orphaned Systems (Quick Wins)
**Effort**: Small — code exists, just needs to be connected.

| Task | Files to Modify | Description |
|------|----------------|-------------|
| Call `announceShields()` on shield hit | `CombatManager.ts` or `Game.ts` | After shield damage, call `voiceAnnouncer.announceShields(ship.shieldStrength)` |
| Play damage report voices | `CombatManager.ts`, `SoundEffects.ts` | Add `playDamageReport(system)` method, call when subsystem state changes |
| Wire WOPR telemetry audio | `PrologueScreen.ts`, `GameOverScreen.ts` | Play per-character beep during typewriter effect |

### Phase 2: Gameplay Depth (Ship Systems & Troop Movement)
**Effort**: Medium — logic needs to be designed and implemented.

| Task | Files to Modify | Description |
|------|----------------|-------------|
| Ship system damage effects | `Game.ts`, `ZylonShip.ts`, `CombatManager.ts` | Engine damage → reduce max speed. Scanner damage → degrade radar (fewer blips, shorter range). Hull damage → warnings + game over at Destroyed. |
| Troop movement AI | `TroopMovementManager.ts`, `GalaxyMapModel.ts` | Every update interval: pick random enemy sector, move 1-2 ships to random adjacent sector. Track occupation changes. |
| Station siege timer | `TroopMovementManager.ts`, `Game.ts` | When station surrounded for N updates, destroy it. Announce to player. Check all-stations-lost game-over condition. |
| Fighter ship variant | `HumonShip.ts`, new `HumonFighterModel.ts` | Create intermediate model between Scout and Destroyer. Give Fighter distinct AI (more aggressive maneuvers, faster firing). |

### Phase 3: Visual Polish
**Effort**: Medium — new rendering code needed.

| Task | Files to Modify | Description |
|------|----------------|-------------|
| Repair beam effect | `ZylonStation.ts`, `EntitySpawner.ts` | Create a glowing cylinder or ribbon mesh from station to ship origin. Animate with emissive pulsing over 8-second repair. Dispose on complete. |
| Scanner beam glow | `ScannerDisplay.ts` | Apply CSS `filter: blur(2px)` on the beam canvas layer, or draw a wider semi-transparent beam behind the main line. |
| Crosshair texture | `HudOverlay.ts` | Replace DOM lines with an `<img>` or SVG reticle for a more detailed look. |

### Phase 4: 3D Model Import (DONE)
Needs neither a Mac nor Xcode: see Section 1.

| Task | Description |
|------|-------------|
| Convert .scn → .glb with PBR textures | Done by `tools/scn2glb.py` |
| Integrate .glb into Babylon.js | Done in `src/models/ModelLibrary.ts` |
| Optimize for web | Done: equal vertices merged, textures as WebP, 9 MB for all four. No Draco compression: most of each file is textures, and Babylon.js gets its decoder from another server |
| Convert galacticmap.dae → .glb | Not needed: the map is drawn in code |
| Fallback: keep procedural models | If .glb unavailable, current PBR procedurals serve as fallback |

### Phase 5: Companion Controller (Stretch)
**Effort**: Large — requires new UI and server infrastructure.

| Task | Files to Modify | Description |
|------|----------------|-------------|
| Implement WebSocket server | `WebSocketServer.ts` | Use a Vite plugin or small Express sidecar to run a real WS server |
| Build companion HTML page | New file: `public/companion.html` | Mobile-friendly control panel with buttons for all commands |
| Wire remaining commands | `CommandRouter.ts` | Implement Abort (cancel warp), Attack (auto-target), Tac (toggle tactical) |
| Connection UI | `HudOverlay.ts` | Show connection status indicator when companion is linked |

---

## 4. Priority Summary

| Priority | Feature | Effort | Impact |
|----------|---------|--------|--------|
| **P0** | Wire `announceShields()` | Trivial | Immediate audio feedback on combat hits |
| **P0** | Wire damage report voices | Small | 11 voice clips brought to life |
| **P1** | Ship system damage effects | Medium | Adds survival depth and tension |
| **P1** | Troop movement + siege | Medium | Core strategic pressure loop |
| **P1** | Repair beam visual | Small | Starbase visits feel rewarding |
| **P2** | Fighter ship variant | Medium | Enemy variety |
| **P2** | Scanner beam glow | Small | Visual polish |
| **P2** | WOPR telemetry audio | Small | Atmospheric detail |
| Done | 3D model import (.glb) | Large | Highest visual fidelity |
| **P3** | Companion controller | Large | Multiplayer novelty |
