/**
 * Top-level game orchestrator.
 * Creates the Babylon.js scene, manages the game loop, and coordinates subsystems.
 */

import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { createScene, SceneContext } from '@/scene/SceneSetup';
import { StarfieldManager } from '@/scene/StarfieldManager';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { CameraRig } from '@/scene/CameraRig';
import { WarpEffect } from '@/scene/WarpEffect';
import { ZylonShip } from '@/entities/ZylonShip';
import { InputManager } from '@/input/InputManager';
import { ViewModeManager } from '@/ui/ViewModeManager';
import { HudOverlay } from '@/ui/HudOverlay';
import { GalacticMapOverlay } from '@/ui/GalacticMapOverlay';
import { ScannerDisplay } from '@/ui/ScannerDisplay';
import { TacticalDisplay } from '@/ui/TacticalDisplay';
import { HelpOverlay } from '@/ui/HelpOverlay';
import { AlertSystem } from '@/ui/AlertSystem';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { CombatManager } from '@/combat/CombatManager';
import { EntitySpawner } from '@/scene/EntitySpawner';
import { Difficulty, difficultyScalar, ViewMode } from '@/core/types';
import { GameStateManager } from '@/core/GameStateManager';
import { END_GAME_CAUSES } from '@/core/RankCalculator';
import { AudioManager } from '@/audio/AudioManager';
import { EngineSound } from '@/audio/EngineSound';
import { PhotonSoundPool } from '@/audio/PhotonSoundPool';
import { SoundEffects } from '@/audio/SoundEffects';
import { VoiceAnnouncer } from '@/audio/VoiceAnnouncer';
import { WarpSoundSequence } from '@/audio/WarpSoundSequence';
import { preloadAllAudio } from '@/audio/AudioPreloader';
import { GamepadController } from '@/input/GamepadController';
import { GalacticMap3D } from '@/ui/GalacticMap3D';
import { PostProcessing } from '@/scene/PostProcessing';
import { HapticFeedback } from '@/core/HapticFeedback';
import { TroopMovementManager } from '@/galaxy/TroopMovementManager';
import { PerformanceMonitor } from '@/core/PerformanceMonitor';
import { SectorGridType } from '@/core/types';
import { radiansToDegrees, randIntRange } from '@/utils/MathUtils';
import { ObjectViewer } from '@/ui/ObjectViewer';

export class Game {
  private ctx: SceneContext;
  private sectorObjects!: SectorObjectsNode;
  private starfieldManager!: StarfieldManager;
  private cameraRig!: CameraRig;
  private warpEffect!: WarpEffect;
  private ship!: ZylonShip;
  private inputManager!: InputManager;
  private viewModeManager!: ViewModeManager;
  private hud!: HudOverlay;
  private galacticMapOverlay!: GalacticMapOverlay;
  private scannerDisplay!: ScannerDisplay;
  private tacticalDisplay!: TacticalDisplay;
  private helpOverlay!: HelpOverlay;
  private alertSystem!: AlertSystem;
  private galaxyModel!: GalaxyMapModel;
  private combatManager!: CombatManager;
  private entitySpawner!: EntitySpawner;
  private stateManager: GameStateManager;
  private audioManager!: AudioManager;
  private engineSound!: EngineSound;
  private photonSoundPool!: PhotonSoundPool;
  private soundEffects!: SoundEffects;
  private voiceAnnouncer!: VoiceAnnouncer;
  private warpSoundSequence!: WarpSoundSequence;
  private gamepadController!: GamepadController;
  private galacticMap3D!: GalacticMap3D;
  private postProcessing!: PostProcessing;
  private troopMovement!: TroopMovementManager;
  private objectViewer!: ObjectViewer;
  private perfMonitor: PerformanceMonitor;

  private gameOver = false;
  private paused = false;
  private lastFrameTime = 0;
  private onGameEnd: ((cause: string, occupiedRatio: number, diffScalar: number) => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    options?: {
      stateManager?: GameStateManager;
      onGameEnd?: (cause: string, occupiedRatio: number, diffScalar: number) => void;
    },
  ) {
    this.stateManager = options?.stateManager ?? new GameStateManager();
    this.onGameEnd = options?.onGameEnd ?? null;
    this.perfMonitor = new PerformanceMonitor();
    this.ctx = createScene(canvas);
    this.init();
  }

  private async init(): Promise<void> {
    await this.setupAudio();
    this.setupScene();
    this.setupInput();
    this.setupUI();
    this.setupPostProcessing();
    this.startGameLoop();
  }

  private get difficulty(): Difficulty {
    return this.stateManager.settings.difficulty;
  }

  private async setupAudio(): Promise<void> {
    this.audioManager = new AudioManager();
    await preloadAllAudio(this.audioManager);
    this.engineSound = new EngineSound(this.audioManager);
    this.photonSoundPool = new PhotonSoundPool(this.audioManager);
    this.soundEffects = new SoundEffects(this.audioManager);
    this.voiceAnnouncer = new VoiceAnnouncer(this.audioManager);
    this.warpSoundSequence = new WarpSoundSequence(this.audioManager);
  }

  private setupScene(): void {
    const { scene } = this.ctx;

    // The sectorObjectsNode is the pivoting container.
    // Ship sits at origin; this node rotates to simulate steering.
    this.sectorObjects = new SectorObjectsNode(scene);

    // Player ship (invisible, at origin — camera POV)
    this.ship = new ZylonShip(scene);
    const shipNode = new TransformNode('shipTransform', scene);
    this.ship.parent = shipNode;

    // Camera rig attached to the ship
    this.cameraRig = new CameraRig(scene, shipNode);

    // View mode manager
    this.viewModeManager = new ViewModeManager(this.cameraRig);

    // Create starfield attached to sectorObjectsNode
    this.starfieldManager = new StarfieldManager(scene, this.sectorObjects);

    // Warp tunnel effect
    this.warpEffect = new WarpEffect(scene);

    // Galaxy model
    this.galaxyModel = new GalaxyMapModel(difficultyScalar(this.difficulty));

    // Combat system
    this.combatManager = new CombatManager(scene, this.sectorObjects, {
      onPlayerDestroyed: (cause) => {
        HapticFeedback.oldSchool();
        this.endGame(cause === 'energy'
          ? END_GAME_CAUSES.energyDepleted
          : END_GAME_CAUSES.playerDestroyed);
      },
      onEnemyDestroyed: (enemy) => {
        this.soundEffects.explosion();
        HapticFeedback.error();
        this.galaxyModel.removeShip(this.ship.currentSectorNumber, enemy.shipType);
      },
      onStationDestroyed: () => {
        this.galaxyModel.clearSector(this.ship.currentSectorNumber);
        this.soundEffects.explosion();
        setTimeout(() => this.soundEffects.badIdea(), 1700);
      },
      onPlayerShieldHit: () => {
        this.hud.shieldFlash();
        this.soundEffects.shieldHit();
        this.voiceAnnouncer.announceShields(this.ship.shieldStrength);
        HapticFeedback.medium();
      },
      onShieldsFailed: () => this.alertSystem.activateAlert('SHIELD FAILURE!'),
      onSectorCleared: () => {
        this.soundEffects.enemyAlert();
        this.hud.updateEnemyIndicator(0);
      },
    });

    this.entitySpawner = new EntitySpawner(this.combatManager);

    // Troop movement manager
    this.troopMovement = new TroopMovementManager(difficultyScalar(this.difficulty));

    // Start with speed 2 (matches iOS setupShip line 813)
    this.ship.currentSpeed = 2;

    // Start engine hum
    this.engineSound.start();
  }

  private setupInput(): void {
    this.inputManager = new InputManager(document.body);
    this.inputManager.invertedAxis = this.stateManager.settings.invertedAxis;

    // Keyboard shortcuts — use e.code (physical key) for IME resilience on Windows
    window.addEventListener('keydown', (e) => {
      switch (e.code) {
        case 'KeyV':
          this.viewModeManager.toggleForeAft();
          this.soundEffects.beep();
          break;
        case 'KeyG':
          this.toggleGalacticMap();
          this.soundEffects.beep();
          break;
        case 'KeyH':
          this.helpOverlay.toggle();
          break;
        case 'KeyT':
          // Toggle tactical display
          this.tacticalDisplay.toggle();
          if (this.tacticalDisplay.engaged) {
            this.scannerDisplay.show();
          } else {
            this.scannerDisplay.hide();
          }
          break;
        case 'Space':
          // Fire torpedo
          if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
            const fired = this.combatManager.fireZylonTorpedo(
              this.ship,
              difficultyScalar(this.difficulty),
              this.viewModeManager.currentMode,
            );
            if (fired) {
              this.photonSoundPool.play();
            } else {
              this.photonSoundPool.playFail();
            }
          }
          break;
        case 'KeyF':
          this.toggleShields();
          break;
        case 'Digit0': case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4':
        case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8': case 'Digit9':
          if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
            this.ship.currentSpeed = parseInt(e.code.charAt(5), 10);
          }
          break;
        case 'Numpad0': case 'Numpad1': case 'Numpad2': case 'Numpad3': case 'Numpad4':
        case 'Numpad5': case 'Numpad6': case 'Numpad7': case 'Numpad8': case 'Numpad9':
          if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
            this.ship.currentSpeed = parseInt(e.code.charAt(6), 10);
          }
          break;
        case 'Equal': case 'NumpadAdd':
          if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
            this.ship.currentSpeed = Math.min(9, this.ship.currentSpeed + 1);
          }
          break;
        case 'Minus': case 'NumpadSubtract':
          if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
            this.ship.currentSpeed = Math.max(0, this.ship.currentSpeed - 1);
          }
          break;
        case 'ArrowLeft':
          if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
            this.galacticMapOverlay.navigateByDelta(-1);
            this.soundEffects.beep();
          }
          break;
        case 'ArrowRight':
          if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
            this.galacticMapOverlay.navigateByDelta(1);
            this.soundEffects.beep();
          }
          break;
        case 'ArrowUp':
          if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
            this.galacticMapOverlay.navigateByDelta(-16);
            this.soundEffects.beep();
          }
          break;
        case 'ArrowDown':
          if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
            this.galacticMapOverlay.navigateByDelta(16);
            this.soundEffects.beep();
          }
          break;
        case 'Enter':
          if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
            this.initiateWarp();
          }
          break;
        case 'F10':
          if (this.objectViewer.isActive) {
            this.objectViewer.exit();
          } else {
            this.paused = true;
            this.objectViewer.enter();
          }
          break;
      }
    });

    // Gamepad controller
    this.gamepadController = new GamepadController({
      onFire: () => {
        if (!this.ship.isCurrentlyInWarp && !this.gameOver) {
          const fired = this.combatManager.fireZylonTorpedo(
            this.ship,
            difficultyScalar(this.difficulty),
            this.viewModeManager.currentMode,
          );
          if (fired) {
            this.photonSoundPool.play();
          } else {
            this.photonSoundPool.playFail();
          }
        }
      },
      onToggleShields: () => this.toggleShields(),
      onToggleView: () => {
        this.viewModeManager.toggleForeAft();
        this.soundEffects.beep();
      },
      onToggleGalacticMap: () => {
        this.toggleGalacticMap();
        this.soundEffects.beep();
      },
    });

    // Hide touch joystick when gamepad connects, show when disconnects
    this.gamepadController.onConnect(() => {
      this.inputManager.hideJoystick();
    });
    this.gamepadController.onDisconnect(() => {
      this.inputManager.showJoystick();
    });
  }

  private setupUI(): void {
    const parent = this.ctx.engine.getRenderingCanvas()!.parentElement!;

    this.hud = new HudOverlay(parent);
    this.scannerDisplay = new ScannerDisplay(parent);
    this.tacticalDisplay = new TacticalDisplay(parent);
    this.alertSystem = new AlertSystem(parent);
    this.helpOverlay = new HelpOverlay(parent);

    this.galacticMapOverlay = new GalacticMapOverlay(parent, {
      onTargetChanged: (sectorIndex) => {
        this.ship.targetSectorNumber = sectorIndex;
        this.galacticMapOverlay.updateDisplay(
          this.galaxyModel,
          this.ship.currentSectorNumber,
          this.ship.targetSectorNumber,
        );
      },
      onWarpRequested: () => this.initiateWarp(),
      onQuadrantSelected: (quadrant) => {
        this.galacticMapOverlay.updateDisplay(
          this.galaxyModel,
          this.ship.currentSectorNumber,
          this.ship.targetSectorNumber,
        );
        // Announce quadrant name (matches iOS kohai.speak)
        if (quadrant) {
          const clipName = quadrant === 'alpha' ? 'AlphaSector'
            : quadrant === 'beta' ? 'BetaSector'
            : quadrant === 'gamma' ? 'GammaSector'
            : 'DeltaSector';
          this.soundEffects.playClip(clipName);
        }
      },
    });

    // 3D galactic map overlay
    this.galacticMap3D = new GalacticMap3D(parent);
    this.galacticMap3D.setSectorSelectedCallback((sector) => {
      this.ship.targetSectorNumber = sector;
      this.soundEffects.beep();
    });

    // Object viewer (F10 test mode)
    this.objectViewer = new ObjectViewer(
      parent,
      this.ctx.scene,
      this.sectorObjects.node,
    );
    this.objectViewer.onExit = () => {
      this.paused = false;
    };
  }

  private setupPostProcessing(): void {
    const canvas = this.ctx.engine.getRenderingCanvas()!;
    this.postProcessing = new PostProcessing(
      canvas, this.ctx.scene, this.cameraRig.forwardCamera,
    );
  }

  /** The tint follows in the game loop */
  private toggleShields(): void {
    if (this.ship.isCurrentlyInWarp || this.gameOver) return;
    switch (this.ship.toggleShields()) {
      case 'up':
        this.soundEffects.shieldsUp();
        break;
      case 'down':
        this.soundEffects.shieldsDown();
        break;
      case 'refused':
        this.soundEffects.torpedoFail();
        break;
    }
  }

  private toggleGalacticMap(): void {
    this.viewModeManager.toggleGalacticMap();
    if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
      this.galacticMapOverlay.updateDisplay(
        this.galaxyModel,
        this.ship.currentSectorNumber,
        this.ship.targetSectorNumber,
      );
      this.galacticMapOverlay.show();
      this.hud.hide();
      this.helpOverlay.hide();
      this.soundEffects.playClip('galacticMap');
    } else {
      this.galacticMapOverlay.hide();
      this.hud.show();
    }
  }

  /**
   * Initiate warp travel to target sector.
   * Ported from ZylonGameViewController.gridWarp() lines 482-522.
   */
  private initiateWarp(): void {
    if (this.ship.isCurrentlyInWarp || this.gameOver) return;
    if (this.ship.targetSectorNumber === this.ship.currentSectorNumber) return;

    const speedBeforeWarp = this.ship.currentSpeed;
    const targetAtWarp = this.ship.targetSectorNumber;

    // Deduct energy
    const energyUsed =
      Math.abs(this.ship.currentSectorNumber - this.ship.targetSectorNumber) *
      difficultyScalar(this.difficulty);
    this.ship.energyStore -= energyUsed;
    this.ship.isCurrentlyInWarp = true;
    this.alertSystem.deactivateAlert();

    // Clear current sector entities
    this.combatManager.clearSector();

    // Force forward view
    if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
      this.toggleGalacticMap();
    }
    if (this.viewModeManager.currentMode === ViewMode.AftView) {
      this.viewModeManager.setMode(ViewMode.ForeView);
    }

    // Max speed during warp
    this.ship.currentSpeed = 9;

    // Play warp sound sequence and enable motion blur
    this.warpSoundSequence.play();
    try {
      this.postProcessing.enableMotionBlur();
    } catch {
      // GPU motion blur may fail on some hardware — warp still works without it
    }

    // Start warp visual — resolves after 6 seconds
    this.warpEffect.start().then(() => {
      this.postProcessing.disableMotionBlur();
      if (this.gameOver) return;

      // Arrive at destination
      this.ship.currentSpeed = speedBeforeWarp;
      this.ship.isCurrentlyInWarp = false;
      this.ship.currentSectorNumber = targetAtWarp;

      // Pick a new random target
      this.ship.targetSectorNumber = randIntRange(0, 126);

      // Announce sector arrival
      this.voiceAnnouncer.announceSector(targetAtWarp);

      // Populate sector after 1 more second (7s total from warp start)
      setTimeout(() => {
        this.entitySpawner.populateSector(this.ship, this.galaxyModel, () => {
          this.alertSystem.deactivateAlert();
          this.soundEffects.refuelComplete();
        });
      }, 1000);
    });
  }

  private startGameLoop(): void {
    const { engine, scene } = this.ctx;
    this.lastFrameTime = performance.now();

    engine.runRenderLoop(() => {
      const now = performance.now();
      const deltaSeconds = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;

      this.perfMonitor.recordFrame();

      if (!this.gameOver && !this.paused) {
        // Troop movements and game-end checks
        this.troopMovement.update(this.galaxyModel);
        this.checkForGameEnd();

        // Phase 1: updateAtTime equivalent
        this.starfieldManager.updateStars(this.ship.currentSpeed);

        // Phase 2: didRenderScene equivalent — apply input and update ship
        if (!this.ship.isCurrentlyInWarp) {
          this.turnShip();

          // Phase 4: Combat update
          this.combatManager.update(
            this.ship,
            difficultyScalar(this.difficulty),
            deltaSeconds,
          );
        }
        this.ship.updateShipSystems(difficultyScalar(this.difficulty));

        // Update engine sound volume based on speed
        this.engineSound.setSpeed(this.ship.currentSpeed);

        // Update HUD
        this.hud.update(
          this.ship.energyStore,
          this.ship.shieldStrength,
          this.ship.currentSpeed,
          this.ship.currentSectorNumber,
          this.ship.targetSectorNumber,
          this.ship.isCurrentlyInWarp,
        );
        this.hud.setShields(this.ship.shieldsAreUp);
        this.hud.updateEnemyIndicator(this.combatManager.enemyCount);

        // Update scanner
        this.scannerDisplay.render(deltaSeconds);

        // Update tactical display
        if (this.tacticalDisplay.engaged) {
          const eulerX = this.sectorObjects.node.rotationQuaternion
            ? radiansToDegrees(this.sectorObjects.node.rotation.x) : 0;
          const eulerY = this.sectorObjects.node.rotationQuaternion
            ? radiansToDegrees(this.sectorObjects.node.rotation.y) : 0;
          this.tacticalDisplay.update(
            eulerX,
            eulerY,
            this.ship.shieldsAreUp,
            this.ship.shieldStrength,
            this.ship.energyStore,
            this.combatManager.enemyCount,
            this.combatManager.getNearestEnemyDistance(),
          );
        }
      }

      scene.render();
    });
  }

  /**
   * Check for victory or loss conditions.
   * Ported from ZylonGameViewController.checkForGameEnd() lines 1078-1088.
   */
  private checkForGameEnd(): void {
    if (this.gameOver) return;

    const stationCount = this.galaxyModel.map.filter(
      (s) => s.sectorType === SectorGridType.Starbase,
    ).length;
    const enemyCount = this.galaxyModel.map.filter(
      (s) => s.sectorType === SectorGridType.Enemy ||
             s.sectorType === SectorGridType.Enemy2 ||
             s.sectorType === SectorGridType.Enemy3,
    ).length;

    if (stationCount === 0) {
      this.endGame(END_GAME_CAUSES.allStationsDestroyed);
    } else if (enemyCount === 0) {
      this.endGame(END_GAME_CAUSES.victory);
    } else if (this.ship.energyStore <= 0) {
      this.endGame(END_GAME_CAUSES.energyDepleted);
    }
  }

  /** End the game with a cause message and notify the screen manager */
  private endGame(cause: string): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.alertSystem.deactivateAlert();
    this.soundEffects.deathExplosion();
    this.engineSound.stop();

    const ratio = this.galaxyModel.occupiedSectorRatio;
    const scalar = difficultyScalar(this.difficulty);

    if (this.onGameEnd) {
      this.onGameEnd(cause, ratio, scalar);
    }
  }

  /**
   * Apply joystick/keyboard input to rotate the sectorObjectsNode.
   * Ported from ZylonGameViewController.turnShip() lines 1219-1239.
   */
  private turnShip(): void {
    // Only apply steering in fore or aft view
    if (this.viewModeManager.currentMode === ViewMode.GalacticMap) return;

    const input = this.inputManager.getInput();
    let xThrust = input.xThrust;
    let yThrust = input.yThrust;

    // Merge gamepad stick input if connected
    if (this.gamepadController.isConnected) {
      const gpInput = this.gamepadController.poll();
      xThrust += gpInput.xThrust;
      yThrust += gpInput.yThrust;
    }

    this.sectorObjects.applyJoystickInput(xThrust, yThrust);
  }

  dispose(): void {
    this.objectViewer.dispose();
    this.combatManager.dispose();
    this.starfieldManager.dispose();
    this.warpEffect.dispose();
    this.inputManager.dispose();
    this.gamepadController.dispose();
    this.hud.dispose();
    this.scannerDisplay.dispose();
    this.tacticalDisplay.dispose();
    this.alertSystem.dispose();
    this.helpOverlay.dispose();
    this.galacticMapOverlay.dispose();
    this.galacticMap3D.dispose();
    this.postProcessing.dispose();
    this.engineSound.dispose();
    this.photonSoundPool.dispose();
    this.soundEffects.dispose();
    this.voiceAnnouncer.dispose();
    this.warpSoundSequence.dispose();
    this.audioManager.dispose();
    this.ctx.engine.dispose();
  }
}
