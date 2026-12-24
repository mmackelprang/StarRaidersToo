/**
 * Top-level game orchestrator.
 * Creates the Babylon.js scene, manages the game loop, and coordinates subsystems.
 */

import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { createScene, SceneContext } from '@/scene/SceneSetup';
import { StarfieldManager } from '@/scene/StarfieldManager';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { CameraRig } from '@/scene/CameraRig';
import { WarpEffect } from '@/scene/WarpEffect';
import { ZylonShip } from '@/entities/ZylonShip';
import { Commands } from '@/input/Commands';
import { InputManager, Thrust } from '@/input/InputManager';
import { bindKeys } from '@/input/KeyBindings';
import { onHiddenTaps, onHiddenWord } from '@/input/HiddenSwitch';
import { ViewModeManager } from '@/ui/ViewModeManager';
import { HudOverlay } from '@/ui/HudOverlay';
import { GalacticMapOverlay } from '@/ui/GalacticMapOverlay';
import { ScannerDisplay, scannerTargets } from '@/ui/ScannerDisplay';
import { TacticalDisplay } from '@/ui/TacticalDisplay';
import { EnemyMarks } from '@/ui/EnemyMarks';
import type { GuideOverlay } from '@/ui/GuideOverlay';
import { HelpOverlay } from '@/ui/HelpOverlay';
import { LoadingScreen } from '@/ui/LoadingScreen';
import { AlertSystem } from '@/ui/AlertSystem';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { CombatManager } from '@/combat/CombatManager';
import { EntitySpawner } from '@/scene/EntitySpawner';
import { RepairBeam } from '@/scene/RepairBeam';
import { sightings, type Sighting } from '@/scene/Sight';
import { Difficulty, difficultyScalar, ViewMode } from '@/core/types';
import { GameStateManager } from '@/core/GameStateManager';
import { END_GAME_CAUSES } from '@/core/RankCalculator';
import { AudioManager } from '@/audio/AudioManager';
import { EngineSound } from '@/audio/EngineSound';
import { PhotonSoundPool } from '@/audio/PhotonSoundPool';
import { SoundEffects } from '@/audio/SoundEffects';
import { VoiceAnnouncer } from '@/audio/VoiceAnnouncer';
import { WarpSoundSequence } from '@/audio/WarpSoundSequence';
import { EFFECTS, MUSIC, loadAudio, preloadAudio, warnOfMissing } from '@/audio/AudioPreloader';
import { GamepadController } from '@/input/GamepadController';
import { TouchControls } from '@/input/TouchControls';
import { Explosions } from '@/particles/ExplosionEffect';
import { prepareParticles } from '@/particles/GameParticles';
import { PostProcessing } from '@/scene/PostProcessing';
import { HapticFeedback } from '@/core/HapticFeedback';
import { FleetRaids, type Raid } from '@/galaxy/FleetRaids';
import { PerformanceMonitor } from '@/core/PerformanceMonitor';
import { SectorGridType } from '@/core/types';
import { randIntRange } from '@/utils/MathUtils';
import { ModelLibrary } from '@/models/ModelLibrary';
import { prepareTorpedoes } from '@/models/TorpedoModel';
import { ObjectViewer } from '@/ui/ObjectViewer';
import { PauseOverlay } from '@/ui/PauseOverlay';
import { FinalFlash } from '@/ui/FinalFlash';
import { FlashLimit } from '@/ui/FlashLimit';
import { MessageDisplay } from '@/ui/MessageDisplay';
import { RaidLine } from '@/ui/RaidLine';
import { GameClock } from '@/core/GameClock';

/** iOS: gridWarp(). The sector fills some time after the arrival */
const WARP_SECONDS = 6;
const SECONDS_UNTIL_POPULATED = 1;

export class Game {
  private ctx: SceneContext;
  private sectorObjects!: SectorObjectsNode;
  private starfieldManager!: StarfieldManager;
  private cameraRig!: CameraRig;
  private warpEffect!: WarpEffect;
  private ship!: ZylonShip;
  /** Null without a warp. The target of the ship may change during one */
  private warpDestination: number | null = null;
  private commands!: Commands;
  private inputManager!: InputManager;
  private viewModeManager!: ViewModeManager;
  private hud!: HudOverlay;
  private galacticMapOverlay!: GalacticMapOverlay;
  private scannerDisplay!: ScannerDisplay;
  private tacticalDisplay!: TacticalDisplay;
  /** Null until god mode is switched on */
  private enemyMarks: EnemyMarks | null = null;
  private helpOverlay!: HelpOverlay;
  private alertSystem!: AlertSystem;
  private galaxyModel!: GalaxyMapModel;
  private combatManager!: CombatManager;
  private entitySpawner!: EntitySpawner;
  private repairBeam: RepairBeam | null = null;
  private explosions!: Explosions;
  private stateManager: GameStateManager;
  private audioManager: AudioManager;
  private engineSound!: EngineSound;
  private photonSoundPool!: PhotonSoundPool;
  private soundEffects!: SoundEffects;
  private voiceAnnouncer!: VoiceAnnouncer;
  private warpSoundSequence!: WarpSoundSequence;
  private gamepadController!: GamepadController;
  private touchControls!: TouchControls;
  /** The player has a finger, not a mouse. It may change, as when a tablet gets a keyboard */
  private touchScreen!: MediaQueryList;
  private postProcessing!: PostProcessing;
  private raids!: FleetRaids;
  private objectViewer!: ObjectViewer;
  private loadingScreen: LoadingScreen;
  private pauseOverlay!: PauseOverlay;
  private finalFlash!: FinalFlash;
  private messages!: MessageDisplay;
  private raidLine!: RaidLine;
  private perfMonitor: PerformanceMonitor;
  private clock = new GameClock();

  /** Every listener of this object on the window ends with it */
  private listeners = new AbortController();

  /** False while the sounds are loading. Until then only the scene and the loading screen exist */
  private isSetUp = false;
  private gameOver = false;
  /** By P or a hidden tab. The object viewer stops the game on its own, see `paused` */
  private pausedByPlayer = false;
  private lastFrameTime = 0;
  private readonly guide: Pick<GuideOverlay, 'open' | 'isOpen'>;
  private onGameEnd: ((cause: string, occupiedRatio: number, diffScalar: number) => void) | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    options: {
      /** That of the page. It outlives the game */
      audioManager: AudioManager;
      stateManager?: GameStateManager;
      onGameEnd?: (cause: string, occupiedRatio: number, diffScalar: number) => void;
      /** The player's guide. The game waits while it is open */
      guide: Pick<GuideOverlay, 'open' | 'isOpen'>;
      /** Something broke while the game was set up. It will never run, and somebody must dispose of it */
      onFailure: (error: unknown) => void;
    },
  ) {
    this.audioManager = options.audioManager;
    this.stateManager = options.stateManager ?? new GameStateManager();
    this.onGameEnd = options.onGameEnd ?? null;
    this.guide = options.guide;
    this.perfMonitor = new PerformanceMonitor();
    this.ctx = createScene(canvas);
    // Compiled while the sounds load, so that the first shot does not make the game stutter
    prepareTorpedoes(this.ctx.scene);
    prepareParticles(this.ctx.scene);
    this.loadingScreen = new LoadingScreen(this.parentElement);
    this.init().catch((error: unknown) => {
      if (!this.listeners.signal.aborted) options.onFailure(error);
    });
  }

  private async init(): Promise<void> {
    await this.loadSounds();
    if (this.listeners.signal.aborted) return; // Closed meanwhile
    this.isSetUp = true;
    this.setupAudio();
    this.setupScene();
    this.setupInput();
    this.setupUI();
    this.setupControls();
    this.setupPostProcessing();
    this.startGameLoop();
    this.pauseIfHidden(); // Hidden while the sounds were loading
    // In the background, and only now, so that the start does not wait for them. Without them ships have simple shapes
    void ModelLibrary.load(this.ctx.scene);
  }

  private get parentElement(): HTMLElement {
    return this.ctx.canvas.parentElement!;
  }

  private get paused(): boolean {
    return this.pausedByPlayer || this.objectViewer.isActive;
  }

  private get difficulty(): Difficulty {
    return this.stateManager.settings.difficulty;
  }

  /** Effects and voices. The music comes when it comes */
  private async loadSounds(): Promise<void> {
    this.audioManager.getContext(); // Allowed, because it took a click to get here
    void loadAudio(this.audioManager, MUSIC).then(warnOfMissing);
    warnOfMissing(await preloadAudio(this.audioManager, EFFECTS, (done, total) => this.loadingScreen.update(done, total)));
  }

  private setupAudio(): void {
    this.engineSound = new EngineSound(this.audioManager);
    this.photonSoundPool = new PhotonSoundPool(this.audioManager);
    this.soundEffects = new SoundEffects(this.audioManager);
    this.voiceAnnouncer = new VoiceAnnouncer(this.audioManager, this.clock);
    this.warpSoundSequence = new WarpSoundSequence(this.audioManager, this.clock);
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
    this.viewModeManager.onModeChange(() => this.enemyMarks?.clear()); // In the other view they need not glide

    // Create starfield attached to sectorObjectsNode
    this.starfieldManager = new StarfieldManager(scene, this.sectorObjects);

    // Warp tunnel effect
    this.warpEffect = new WarpEffect(scene);

    // Galaxy model
    this.galaxyModel = new GalaxyMapModel(difficultyScalar(this.difficulty));

    this.explosions = new Explosions(scene, this.sectorObjects);

    // Combat system
    this.combatManager = new CombatManager(scene, this.sectorObjects, {
      onPlayerDestroyed: (cause) => {
        HapticFeedback.oldSchool();
        this.endGame(cause === 'energy'
          ? END_GAME_CAUSES.energyDepleted
          : END_GAME_CAUSES.playerDestroyed);
      },
      onEnemyDestroyed: (enemy, at) => {
        // Another torpedo may have ended the game in the same step
        if (!this.gameOver) this.explosions.ship(at);
        this.soundEffects.explosion();
        HapticFeedback.error();
        this.galaxyModel.removeShip(this.ship.currentSectorNumber, enemy.shipType);
      },
      onStationDestroyed: (at) => {
        this.galaxyModel.clearSector(this.ship.currentSectorNumber);
        this.soundEffects.explosion();
        this.checkForGameEnd(); // Now, or the last starbase would still get an alert
        if (this.gameOver) return;
        this.showStationLoss(at);
        this.clock.after(1.7, () => this.soundEffects.badIdea(), 'sector');
      },
      onPlayerShieldHit: (at) => {
        this.hud.shieldFlash();
        // Also when this hit destroyed them, because they still stopped it
        if (this.ship.shieldsAreUp || !this.ship.godMode) this.explosions.shield(at);
        if (this.ship.godMode) {
          if (this.ship.shieldsAreUp) this.soundEffects.shieldHit();
          else this.soundEffects.hullHit(); // As zylonShipHitBy() on iOS
          HapticFeedback.medium();
          return; // Nothing has changed that the voice could tell
        }
        this.soundEffects.shieldHit();
        this.voiceAnnouncer.announceShields(this.ship.shieldStrength);
        HapticFeedback.medium();
      },
      onShieldsFailed: () => this.alertSystem.activateAlert('SHIELD FAILURE!'),
      onSectorCleared: () => {
        if (this.gameOver) return; // The player died in the same step
        this.soundEffects.enemyAlert();
        this.hud.updateEnemyIndicator(0);
      },
    });

    this.entitySpawner = new EntitySpawner(this.combatManager, this.clock, {
      onMessage: (text) => this.messages.show(text),
      onBeam: (on) => {
        this.repairBeam?.dispose();
        const station = on && this.combatManager.activeStation;
        this.repairBeam = station ? new RepairBeam(scene, station) : null;
      },
      onRepaired: () => {
        this.alertSystem.deactivateAlert();
        this.soundEffects.refuelComplete();
      },
    });

    this.raids = new FleetRaids(difficultyScalar(this.difficulty), this.galaxyModel, {
      // Comes once more after the last starbase fell, when the map is closed for good
      onChanged: () => {
        if (!this.gameOver && this.viewModeManager.currentMode === ViewMode.GalacticMap) this.updateGalacticMap();
      },
      onAttack: () => this.soundEffects.alert(this.voiceAnnouncer.speaks),
      onSaved: ({ starbase }) => this.raidLine.tell('saved', starbase),
      onLost: (raid) => this.loseStarbase(raid),
    });

    // Start with speed 2 (matches iOS setupShip line 813)
    this.ship.currentSpeed = 2;

    // Start engine hum
    this.engineSound.start();
  }

  private setupInput(): void {
    this.inputManager = new InputManager(document.body);
    this.inputManager.invertedAxis = this.stateManager.settings.invertedAxis;

    this.commands = new Commands({
      ship: this.ship,
      view: this.viewModeManager,
      sounds: this.soundEffects,
      photonSounds: this.photonSoundPool,
      isOver: () => this.gameOver,
      isPaused: () => this.paused,
      isCovered: () => this.guide.isOpen,
      fireTorpedo: () => this.combatManager.fireZylonTorpedo(
        this.ship,
        difficultyScalar(this.difficulty),
        this.viewModeManager.currentMode,
        this.ship.godMode ? this.sightings() : [],
      ),
      toggleMap: () => this.toggleGalacticMap(),
      moveTarget: (delta) => this.galacticMapOverlay.navigateByDelta(delta),
      showTarget: () => this.updateGalacticMap(),
      toggleTactical: () => {
        this.ship.tacticalDisplayEngaged = !this.ship.tacticalDisplayEngaged;
      },
      startWarp: () => this.startWarp(),
      pause: (on) => {
        this.pausedByPlayer = on;
        this.applyPause();
      },
    });
    document.addEventListener('visibilitychange', () => this.pauseIfHidden(), { signal: this.listeners.signal });

    onHiddenWord(() => this.toggleGodMode(), this.listeners.signal);
    bindKeys(this.commands, {
      toggleHelp: () => { if (!this.gameOver) this.helpOverlay.toggle(); },
      toggleViewer: () => this.openObjectViewer(),
      openGuide: () => this.openGuide(),
    }, this.listeners.signal);

    this.gamepadController = new GamepadController(this.commands);
  }

  /** Joystick and touch buttons. After the UI, because it decides whether they are shown */
  private setupControls(): void {
    this.touchControls = new TouchControls(this.parentElement, this.commands);
    this.touchScreen = window.matchMedia('(pointer: coarse)');
    this.touchScreen.addEventListener('change', () => this.updateControls(), { signal: this.listeners.signal });
    this.gamepadController.onConnect(() => this.updateControls());
    this.gamepadController.onDisconnect(() => this.updateControls());
    this.updateControls();
  }

  /** Show what there is to touch now. Call it whenever something changes that it asks for */
  private updateControls(): void {
    const isPlaying = !this.gameOver && !this.objectViewer.isActive;
    const hasPad = this.gamepadController.isConnected;
    const inFlight = isPlaying && !hasPad && this.viewModeManager.currentMode !== ViewMode.GalacticMap;

    if (inFlight) this.inputManager.showJoystick();
    else this.inputManager.hideJoystick();
    if (inFlight && this.touchScreen.matches) this.touchControls.show();
    else this.touchControls.hide();
    // To go on is possible for everyone: a hidden tab pauses the game also for who has only a mouse
    this.touchControls.setPause(
      isPlaying && (this.pausedByPlayer || (this.touchScreen.matches && !hasPad)),
      this.pausedByPlayer,
    );
  }

  private setupUI(): void {
    const parent = this.parentElement;

    const flashLimit = new FlashLimit();
    this.hud = new HudOverlay(parent, flashLimit);
    this.scannerDisplay = new ScannerDisplay(parent);
    onHiddenTaps(this.scannerDisplay.element, () => this.toggleGodMode(), this.listeners.signal);
    this.tacticalDisplay = new TacticalDisplay(parent);
    this.alertSystem = new AlertSystem(parent, this.audioManager, () => this.voiceAnnouncer.speaks);
    this.helpOverlay = new HelpOverlay(parent, () => this.inputManager.invertedAxis);
    this.pauseOverlay = new PauseOverlay(parent, () => this.openGuide());
    this.finalFlash = new FinalFlash(parent, flashLimit);
    this.messages = new MessageDisplay(parent, this.audioManager);
    this.raidLine = new RaidLine(parent);

    this.galacticMapOverlay = new GalacticMapOverlay(parent, {
      onTargetChanged: (sectorIndex) => this.commands.setTarget(sectorIndex),
      mayChoose: () => this.commands.allowed.map,
      onWarpRequested: () => this.commands.engageWarp(),
      onShields: () => this.commands.toggleShields(),
      onClose: () => this.commands.toggleMap(),
      onDimensionChanged: () => this.soundEffects.beep(),
      onQuadrantSelected: (quadrant) => {
        this.updateGalacticMap();
        // Announce quadrant name (matches iOS kohai.speak)
        if (quadrant) {
          const clipName = quadrant === 'alpha' ? 'AlphaSector'
            : quadrant === 'beta' ? 'BetaSector'
            : quadrant === 'gamma' ? 'GammaSector'
            : 'DeltaSector';
          this.soundEffects.playClip(clipName); // iOS also beeps here. The owner does not want that
        } else {
          this.soundEffects.playClip('galacticMap');
        }
      },
    });

    // Object viewer (F10 test mode)
    this.objectViewer = new ObjectViewer(parent, this.ctx.scene);
    this.objectViewer.onExit = () => this.applyPause();
  }

  private setupPostProcessing(): void {
    this.postProcessing = new PostProcessing(this.ctx.engine.getRenderingCanvas()!);
  }

  /**
   * A wish of the owner that players are not told about. The ship and all starbases take no harm and energy never falls, so
   * the game can only be won. Raids go on, but a starbase still stands when the countdown ends. Marks and arrows show the
   * enemies, and torpedoes follow them.
   */
  private toggleGodMode(): void {
    if (this.gameOver) return;
    const on = !this.ship.godMode;
    this.ship.godMode = on;
    this.galaxyModel.starbasesAreSafe = on;
    this.hud.setGodMode(on);
    this.soundEffects.godMode(on);
    if (on) {
      this.enemyMarks ??= new EnemyMarks(this.parentElement);
    } else {
      this.combatManager.releaseTorpedoes();
      this.enemyMarks?.clear();
    }
  }

  private sightings(): Sighting[] {
    return sightings(this.combatManager.activeEnemies, this.sectorObjects, this.cameraRig.viewCamera);
  }

  /** The viewer closes itself: while it is open, it keeps all keys from the game */
  private openObjectViewer(): void {
    if (this.gameOver || this.paused) return;
    // The blur of a warp, the map and the help would lie over the viewer
    if (!this.commands.allowed.fly || this.helpOverlay.visible) {
      this.soundEffects.torpedoFail();
      return;
    }
    this.objectViewer.enter();
    this.inputManager.releaseKeys();
    this.applyPause();
  }

  /** As with a hidden tab, coming back does not go on by itself */
  private openGuide(): void {
    if (this.gameOver) return;
    this.commands.pause();
    this.inputManager.releaseKeys();
    this.guide.open();
  }

  /** Coming back does not go on by itself: the player presses P when ready */
  private pauseIfHidden(): void {
    if (document.hidden) this.commands.pause();
  }

  /** Bring everything in line with `paused` */
  private applyPause(): void {
    this.clock.paused = this.paused;
    this.audioManager.paused = this.paused;
    this.messages.paused = this.paused;
    this.hud.covered = this.objectViewer.isActive;
    this.messages.covered = this.objectViewer.isActive;
    this.raidLine.covered = this.objectViewer.isActive;
    this.pauseOverlay.setVisible(
      this.pausedByPlayer && !this.objectViewer.isActive,
      this.viewModeManager.currentMode === ViewMode.GalacticMap,
    );
    // Whoever lifts the finger during the pause may do it where the browser does not tell
    if (this.paused) this.inputManager.releaseJoystick();
    this.updateControls();
  }

  private toggleGalacticMap(): void {
    this.viewModeManager.toggleGalacticMap();
    if (this.viewModeManager.currentMode === ViewMode.GalacticMap) {
      this.updateGalacticMap();
      this.galacticMapOverlay.show();
      this.hud.hide();
      this.helpOverlay.hide();
      this.soundEffects.playClip('galacticMap');
    } else {
      this.galacticMapOverlay.hide();
      this.hud.show();
    }
    this.raidLine.overMap = this.viewModeManager.currentMode === ViewMode.GalacticMap;
    this.updateControls();
  }

  private updateGalacticMap(): void {
    this.galacticMapOverlay.updateDisplay(
      this.galaxyModel,
      this.ship.currentSectorNumber,
      this.ship.targetSectorNumber,
      this.raids.raids,
    );
  }

  /**
   * Warp to the target sector. Commands decides whether that is possible.
   * Ported from ZylonGameViewController.gridWarp() lines 482-522.
   */
  private startWarp(): void {
    this.leaveSector();
    const speedBeforeWarp = this.ship.currentSpeed;
    const destination = this.ship.targetSectorNumber;
    this.warpDestination = destination;

    // Deduct energy
    const energyUsed =
      Math.abs(this.ship.currentSectorNumber - this.ship.targetSectorNumber) *
      difficultyScalar(this.difficulty);
    this.ship.useEnergy(energyUsed);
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
    this.postProcessing.enableMotionBlur();

    this.warpEffect.start();
    this.clock.after(WARP_SECONDS, () => this.arrive(destination, speedBeforeWarp), 'sector');
  }

  /** By warp, death or the end of the game: nothing that is still going on there may outlast it */
  private leaveSector(): void {
    this.entitySpawner.leaveSector();
    this.combatManager.clearTorpedoes();
    this.explosions.clear();
    this.warpEffect.stop(); // The energy may run out in it, and nothing may move under the final flash
    this.postProcessing.disableMotionBlur();
  }

  private arrive(sector: number, speed: number): void {
    this.warpEffect.stop();
    this.postProcessing.disableMotionBlur();
    this.ship.currentSpeed = speed;
    this.ship.isCurrentlyInWarp = false;
    this.ship.currentSectorNumber = sector;
    this.warpDestination = null;

    // Pick a new random target
    this.ship.targetSectorNumber = randIntRange(0, 126);
    this.updateGalacticMap();

    // Announce sector arrival
    this.voiceAnnouncer.announceSector(sector);

    this.clock.after(SECONDS_UNTIL_POPULATED, () => {
      this.entitySpawner.populateSector(this.ship, this.galaxyModel);
    }, 'sector');
  }

  /** No fleet leaves or enters these, so whoever warps to a fleet finds it */
  private get playerSectors(): number[] {
    const { currentSectorNumber } = this.ship;
    return this.warpDestination === null ? [currentSectorNumber] : [currentSectorNumber, this.warpDestination];
  }

  /** A raid has taken it. The galaxy knows already */
  private loseStarbase({ starbase }: Raid): void {
    this.checkForGameEnd(); // Now, or the last one would still be announced
    if (this.gameOver) return;
    this.raidLine.tell('lost', starbase);
    this.voiceAnnouncer.announceStationLost(starbase);
    if (starbase !== this.ship.currentSectorNumber) return;
    // Null just after the arrival, when it has not appeared yet and never will, or once a warp away from it has begun.
    // Then the timers of the sector must go on: the arrival is one of them
    const at = this.combatManager.loseStation();
    if (!at) return;
    this.soundEffects.explosion();
    this.showStationLoss(at);
  }

  /** The starbase in this sector explodes, whoever did it */
  private showStationLoss(at: Vector3): void {
    this.explosions.station(at);
    if (this.entitySpawner.loseStation()) this.soundEffects.alert();
  }

  private startGameLoop(): void {
    const { engine, scene } = this.ctx;
    this.lastFrameTime = performance.now();

    engine.runRenderLoop(() => {
      const now = performance.now();
      const deltaSeconds = (now - this.lastFrameTime) / 1000;
      this.lastFrameTime = now;

      this.perfMonitor.recordFrame();

      // In every frame, or the buttons are dead while the map is open
      const stick = this.gamepadController.poll();

      const before = this.clock.steps;
      this.clock.advance(deltaSeconds, () => this.step(stick));
      if (!this.gameOver) this.updateDisplays((this.clock.steps - before) * GameClock.STEP);

      scene.render();
    });
  }

  /** The rules of the game for 1/60 s. How often the screen is drawn does not matter */
  private step(stick: Thrust): void {
    // Also after the end, while the screen fades
    this.warpEffect.update(GameClock.STEP);
    if (this.gameOver) return;

    // Raids and game-end checks
    this.raids.update(this.playerSectors);
    this.checkForGameEnd();
    if (this.gameOver) return;
    // In every step, because neither onSaved nor onLost comes if the player shoots the starbase under attack
    this.raidLine.show(this.raids.attack);
    this.raidLine.update();

    // Phase 1: updateAtTime equivalent
    this.starfieldManager.updateStars(this.ship.currentSpeed);

    // Phase 2: didRenderScene equivalent — apply input and update ship
    if (!this.ship.isCurrentlyInWarp) {
      this.turnShip(stick);

      // Phase 4: Combat update
      this.combatManager.update(this.ship, difficultyScalar(this.difficulty), GameClock.STEP);
      this.repairBeam?.update(GameClock.STEP);
      this.explosions.update(this.ship.currentSpeed, this.combatManager.enemyTorpedoCount);
    }
    this.ship.updateShipSystems(difficultyScalar(this.difficulty));
    this.alertSystem.update();
  }

  /** Once per frame: show what the last step left */
  private updateDisplays(playedSeconds: number): void {
    this.engineSound.setSpeed(this.ship.currentSpeed);

    this.updateHud();
    this.hud.setShields(this.ship.shieldsAreUp);

    this.updateTactical(playedSeconds);
    if (this.ship.godMode) this.updateMarks(playedSeconds);
    this.galacticMapOverlay.render(playedSeconds);
  }

  private updateHud(): void {
    this.hud.update(
      this.ship.energyStore,
      this.ship.shieldStrength,
      this.ship.currentSpeed,
      this.ship.currentSectorNumber,
      this.ship.targetSectorNumber,
      this.ship.isCurrentlyInWarp,
    );
    this.hud.updateEnemyIndicator(this.combatManager.enemyCount);
  }

  /** The player looks out of the window, and not into a warp */
  private get sectorIsShown(): boolean {
    return !this.ship.isCurrentlyInWarp && this.viewModeManager.currentMode !== ViewMode.GalacticMap && !this.objectViewer.isActive;
  }

  private updateMarks(playedSeconds: number): void {
    if (this.sectorIsShown) {
      this.enemyMarks?.update(this.sightings(), (enemy) => this.combatManager.isLockedOn(enemy), playedSeconds);
    } else {
      this.enemyMarks?.clear();
    }
  }

  /** iOS: updateTactical() and updateScanner(). The display stays switched on behind the map and the object viewer, and during a warp */
  private updateTactical(playedSeconds: number): void {
    const shown = this.ship.tacticalDisplayEngaged && this.sectorIsShown;
    this.showTactical(shown);
    if (!shown) return;

    this.tacticalDisplay.update({
      heading: this.sectorObjects.headingDegrees(),
      shieldsUp: this.ship.shieldsAreUp,
      shieldStrength: this.ship.shieldStrength,
      energy: this.ship.energyStore,
      enemyCount: this.combatManager.enemyCount,
      targetDistance: this.combatManager.getNearestEnemyDistance(),
    });
    this.scannerDisplay.updateTargets(
      scannerTargets(this.combatManager.activeEnemies, this.combatManager.activeStation, this.sectorObjects, this.cameraRig.viewCamera),
    );
    this.scannerDisplay.render(playedSeconds);
  }

  private showTactical(visible: boolean): void {
    this.tacticalDisplay.setVisible(visible);
    this.scannerDisplay.setVisible(visible);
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

    const canLose = !this.ship.godMode;
    if (canLose && stationCount === 0) {
      this.endGame(END_GAME_CAUSES.allStationsDestroyed);
    } else if (enemyCount === 0) {
      this.endGame(END_GAME_CAUSES.victory);
    } else if (canLose && this.ship.energyStore <= 0) {
      this.endGame(END_GAME_CAUSES.energyDepleted);
    }
  }

  /** End the game with a cause message and notify the screen manager */
  private endGame(cause: string): void {
    if (this.gameOver) return;
    this.gameOver = true;
    this.leaveSector();
    this.showTactical(false);
    this.enemyMarks?.clear();
    this.galacticMapOverlay.hide();
    this.helpOverlay.hide(); // Or nobody would see the last explosion and the flash
    this.updateHud(); // The game loop does it no more
    this.updateControls();
    this.alertSystem.deactivateAlert();
    this.raidLine.clear();
    this.voiceAnnouncer.forgetWaiting(); // Or it would talk about shields and starbases over the ending
    // iOS: boomAndLose() and justWin()
    if (cause !== END_GAME_CAUSES.victory) this.soundEffects.deathExplosion();
    this.hud.endShieldFlash();
    this.finalFlash.play();
    this.engineSound.stop();

    const ratio = this.galaxyModel.occupiedSectorRatio;
    const scalar = difficultyScalar(this.difficulty);

    if (this.onGameEnd) {
      this.onGameEnd(cause, ratio, scalar);
    }
  }

  /** The player does not wait for the result: no more flashes and words */
  skipEnding(): void {
    this.finalFlash.stop();
    this.voiceAnnouncer.stop();
  }

  /**
   * Apply joystick, keys and gamepad to rotate the sectorObjectsNode.
   * Ported from ZylonGameViewController.turnShip() lines 1219-1239.
   */
  private turnShip(gamepad: Thrust): void {
    if (!this.commands.allowed.fly) return;
    const { xThrust, yThrust } = this.inputManager.getInput(gamepad);
    this.sectorObjects.applyJoystickInput(xThrust, yThrust);
  }

  dispose(): void {
    this.listeners.abort();
    this.loadingScreen.dispose();
    if (this.isSetUp) this.disposeParts();
    this.ctx.dispose();
  }

  /** Some may be missing, if the game broke while they were made */
  private disposeParts(): void {
    this.objectViewer?.dispose();
    this.explosions?.clear();
    this.combatManager?.dispose();
    this.starfieldManager?.dispose();
    this.warpEffect?.dispose();
    this.inputManager?.dispose();
    this.gamepadController?.dispose();
    this.hud?.dispose();
    this.scannerDisplay?.dispose();
    this.tacticalDisplay?.dispose();
    this.enemyMarks?.dispose();
    this.alertSystem?.dispose();
    this.helpOverlay?.dispose();
    this.pauseOverlay?.dispose();
    this.finalFlash?.dispose();
    this.messages?.dispose();
    this.raidLine?.dispose();
    this.repairBeam?.dispose();
    this.galacticMapOverlay?.dispose();
    this.touchControls?.dispose();
    this.postProcessing?.dispose();
    this.engineSound?.dispose();
    this.soundEffects?.dispose();
    this.voiceAnnouncer?.dispose();
    this.warpSoundSequence?.dispose();
    this.audioManager.paused = false; // Last, or the sounds above would be heard once more
  }
}
