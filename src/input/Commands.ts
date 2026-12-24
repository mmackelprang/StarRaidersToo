/**
 * What the player can do, and when it is possible. Keys, gamepad and touch only call it.
 * Ported from the IBActions of ZylonGameViewController.swift.
 *
 * It knows neither the browser nor Babylon.js: Game hands it everything it acts on.
 */

import { ViewMode } from '@/core/types';
import type { PhotonSoundPool } from '@/audio/PhotonSoundPool';
import type { SoundEffects } from '@/audio/SoundEffects';
import type { ZylonShip } from '@/entities/ZylonShip';
import type { ViewModeManager } from '@/ui/ViewModeManager';

const MAX_SPEED = 9;

export interface CommandTargets {
  ship: Pick<ZylonShip,
    'currentSpeed' | 'isCurrentlyInWarp' | 'currentSectorNumber' | 'targetSectorNumber' | 'toggleShields'>;
  view: Pick<ViewModeManager, 'currentMode' | 'toggleForeAft'>;
  sounds: Pick<SoundEffects, 'beep' | 'shieldsUp' | 'shieldsDown' | 'torpedoFail'>;
  photonSounds: Pick<PhotonSoundPool, 'play' | 'playFail'>;
  isOver(): boolean;
  isPaused(): boolean;
  /** The player's guide lies over the game, which must not go on behind it. A gamepad would still reach it */
  isCovered(): boolean;
  /** Returns false if too many torpedoes are in flight */
  fireTorpedo(): boolean;
  toggleMap(): void;
  /** Leads to setTarget() */
  moveTarget(delta: number): void;
  /** Show the target of the ship on the open map */
  showTarget(): void;
  toggleTactical(): void;
  startWarp(): void;
  pause(on: boolean): void;
}

export class Commands {
  constructor(private readonly targets: CommandTargets) {}

  /** `fly` is for fire, speed, steering and the aft view, `map` for the galactic map */
  get allowed(): { fly: boolean; map: boolean } {
    return {
      fly: this.running && !this.targets.ship.isCurrentlyInWarp && !this.mapIsOpen,
      map: this.running,
    };
  }

  fire(): void {
    if (!this.allowed.fly) return;
    const { photonSounds } = this.targets;
    if (this.targets.fireTorpedo()) photonSounds.play();
    else photonSounds.playFail();
  }

  /** Also with the map open, because the fight goes on behind it. The tint follows in the game loop */
  toggleShields(): void {
    const { ship, sounds } = this.targets;
    if (!this.running || ship.isCurrentlyInWarp) return;
    switch (ship.toggleShields()) {
      case 'up':
        sounds.shieldsUp();
        break;
      case 'down':
        sounds.shieldsDown();
        break;
      case 'refused':
        sounds.torpedoFail();
        break;
    }
  }

  toggleView(): void {
    if (!this.allowed.fly) return;
    this.targets.view.toggleForeAft();
    this.targets.sounds.beep();
  }

  toggleMap(): void {
    if (!this.allowed.map) return;
    this.targets.toggleMap();
    this.targets.sounds.beep();
  }

  /** Move the target on the open map by a number of sectors. A row has 16 */
  moveTarget(delta: number): void {
    if (!this.allowed.map || !this.mapIsOpen) return;
    this.targets.moveTarget(delta);
    this.targets.sounds.beep();
  }

  /** The only way to set the target. If it is refused, the map goes back to the old one */
  setTarget(sector: number): void {
    if (!this.mapIsOpen) return;
    if (this.allowed.map) this.targets.ship.targetSectorNumber = sector;
    this.targets.showTarget();
  }

  toggleTactical(): void {
    if (!this.running) return;
    if (this.targets.ship.isCurrentlyInWarp) {
      this.targets.sounds.torpedoFail();
      return;
    }
    this.targets.toggleTactical();
    this.targets.sounds.beep();
  }

  /** iOS: speedChanged(), which also beeps. The owner does not want that: the engine is heard */
  setSpeed(speed: number): void {
    const { ship } = this.targets;
    const wanted = Math.max(0, Math.min(MAX_SPEED, speed));
    if (!this.allowed.fly || wanted === ship.currentSpeed) return;
    ship.currentSpeed = wanted;
  }

  changeSpeed(delta: 1 | -1): void {
    this.setSpeed(this.targets.ship.currentSpeed + delta);
  }

  /** Warp to the target chosen on the open map */
  engageWarp(): void {
    if (!this.allowed.map || !this.mapIsOpen) return;
    const { ship, sounds } = this.targets;
    if (ship.isCurrentlyInWarp || ship.targetSectorNumber === ship.currentSectorNumber) sounds.torpedoFail();
    else this.targets.startWarp();
  }

  /** iOS: pauseGame(). In silence, because the sound stops too */
  togglePause(): void {
    if (!this.targets.isOver() && !this.targets.isCovered()) this.targets.pause(!this.targets.isPaused());
  }

  /** For a hidden tab */
  pause(): void {
    if (!this.targets.isOver()) this.targets.pause(true);
  }

  private get running(): boolean {
    return !this.targets.isOver() && !this.targets.isPaused();
  }

  private get mapIsOpen(): boolean {
    return this.targets.view.currentMode === ViewMode.GalacticMap;
  }
}
