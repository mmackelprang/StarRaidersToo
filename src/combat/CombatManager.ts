/**
 * Central combat coordinator — manages torpedo firing, enemy AI, damage, and cleanup.
 * Ported from ZylonGameViewController combat methods.
 *
 * Each frame:
 *   1. Move enemies by the ship's speed, during a maneuver by a part of it, update their AI (maneuver + fire decision)
 *   2. Update torpedo positions
 *   3. Check collisions
 *   4. Process hits (damage, explosions, cleanup)
 */

import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { HumonShip, ManeuverType } from '@/entities/HumonShip';
import { ZylonShip } from '@/entities/ZylonShip';
import { ZylonStation } from '@/entities/ZylonStation';
import { Torpedo } from '@/entities/Torpedo';
import { TorpedoPool } from '@/combat/TorpedoPool';
import { CollisionHandler, CollisionEvent } from '@/combat/CollisionHandler';
import { Homing } from '@/combat/Homing';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import type { Sighting } from '@/scene/Sight';
import { Constants } from '@/core/Constants';
import { ShipType, ViewMode } from '@/core/types';

/**
 * Enemies see the player coming and give way: during a maneuver the ship gains only this part of its speed on them.
 * On iOS it gains nothing at all, so flying at them is of no use.
 */
const GAIN = 0.15;
/** Nearer than this they no longer let the ship gain on them. From here on their maneuvers lead away, see HumonShip */
const NEAREST_Z = -20;

export interface CombatCallbacks {
  onPlayerDestroyed: (cause: string) => void;
  /** `at` is where the player sees it */
  onEnemyDestroyed: (enemy: HumonShip, at: Vector3) => void;
  onStationDestroyed: (station: ZylonStation, at: Vector3) => void;
  /** In god mode also without shields. `at` is where the player sees the torpedo */
  onPlayerShieldHit: (at: Vector3) => void;
  /** The hit just reported by onPlayerShieldHit destroyed the shields */
  onShieldsFailed: () => void;
  onSectorCleared: () => void;
}

export class CombatManager {
  private scene: Scene;
  private torpedoPool: TorpedoPool;
  private collisionHandler: CollisionHandler;
  private enemies: HumonShip[] = [];
  private station: ZylonStation | null = null;
  private sector: SectorObjectsNode;
  private callbacks: CombatCallbacks;
  private homing: Homing;

  /** Alternating torpedo bay: 1 or 2 */
  private currentTorpedoBay: 1 | 2 = 1;

  constructor(
    scene: Scene,
    sector: SectorObjectsNode,
    callbacks: CombatCallbacks,
  ) {
    this.scene = scene;
    this.sector = sector;
    this.torpedoPool = new TorpedoPool(scene);
    this.collisionHandler = new CollisionHandler();
    this.callbacks = callbacks;
    this.homing = new Homing(sector);
  }

  /**
   * Fire a Zylon torpedo from the player.
   * Ported from ZylonGameViewController.fireTorp() lines 336-364.
   * In god mode Game hands over the enemies, and the torpedo follows one of those in the view.
   */
  fireZylonTorpedo(
    ship: ZylonShip,
    difficultyScalar: number,
    viewMode: ViewMode,
    enemiesToFollow: readonly Sighting[] = [],
  ): boolean {
    const maxTorps = Constants.maxTorpedoes - difficultyScalar;
    const maxForView = viewMode === ViewMode.AftView
      ? Math.max(1, maxTorps - 2)
      : maxTorps;

    if (this.torpedoPool.zylonCount >= maxForView) return false;

    // Deduct energy
    ship.useEnergy(5 * difficultyScalar);

    const driftAmount = 2 / 60;
    const forceZ = 95 / 60;
    const offset = 4;

    let position: Vector3;
    let velocity: Vector3;

    if (viewMode === ViewMode.AftView) {
      position = new Vector3(-0.1, 2, 0);
      velocity = new Vector3(0, 0, forceZ);
    } else if (this.currentTorpedoBay === 1) {
      this.currentTorpedoBay = 2;
      position = new Vector3(offset, -2, 0);
      velocity = new Vector3(-driftAmount, 1.7 / 60, -forceZ);
    } else {
      this.currentTorpedoBay = 1;
      position = new Vector3(-offset, -2, 0);
      velocity = new Vector3(driftAmount, 1.7 / 60, -forceZ);
    }

    const torpedo = this.torpedoPool.fireZylon(position, velocity);
    if (torpedo) this.homing.aim(torpedo, enemiesToFollow);
    return true;
  }

  /** Does a torpedo of the player follow it? */
  isLockedOn(enemy: HumonShip): boolean {
    return this.homing.isTarget(enemy);
  }

  /** Those that follow an enemy fly straight on */
  releaseTorpedoes(): void {
    this.homing.release();
  }

  /**
   * Spawn enemies in the current sector.
   * Ported from ZylonGameViewController.spawnEnemies(). They appear ahead of the player,
   * however the sector is turned.
   */
  spawnEnemies(shipTypes: ShipType[]): void {
    for (const type of shipTypes) {
      const enemy = new HumonShip(this.scene, type);
      this.enemies.push(enemy);
      enemy.parent = this.sector.node;
      enemy.position = this.sector.toLocal(enemy.position);
    }
  }

  /** Spawn a starbase straight ahead of the player, upright however the ship turns */
  spawnStation(): void {
    this.station = new ZylonStation(this.scene);
    this.station.parent = this.sector.node;
    this.station.position = this.sector.toLocal(this.station.position);
    this.station.update(0, this.sector.upright());
  }

  /**
   * Per-frame combat update.
   * Returns true if the player was destroyed this frame.
   */
  update(ship: ZylonShip, difficultyScalar: number, deltaSeconds: number): boolean {
    // Update station rotation
    if (this.station) {
      this.station.update(deltaSeconds, this.sector.upright());
    }

    // The ship stays at the origin, so its speed brings the enemies closer, and those ahead also during a maneuver.
    // An enemy behind keeps up with the ship. So nobody can lose one by flying away
    const approach = this.sector.toLocal(new Vector3(0, 0, ship.currentSpeed / 5));
    const gain = approach.scale(GAIN);

    // Update enemy AI
    for (const enemy of this.enemies) {
      if (enemy.currentManeuverType === ManeuverType.FullStop) enemy.carry(approach);
      else if (this.sector.toWorld(enemy.position).z < NEAREST_Z) enemy.carry(gain);
      const wantsToFire = enemy.maneuver(this.sector);
      enemy.lookAtPlayer();

      if (wantsToFire) {
        this.torpedoPool.fireHumon(this.sector.toWorld(enemy.position));
      }
    }

    // Update torpedoes
    this.homing.step(this.enemies, this.torpedoPool.activeTorpedoes);
    this.torpedoPool.update();

    // Check collisions
    const events = this.collisionHandler.checkCollisions(
      this.torpedoPool,
      this.enemies,
      this.station,
      this.sector,
    );

    // Process collision events
    let playerDestroyed = false;
    for (const event of events) {
      switch (event.type) {
        case 'playerHit':
          playerDestroyed = this.handlePlayerHit(ship, event, difficultyScalar);
          break;
        case 'enemyHit':
          this.handleEnemyHit(event, ship);
          break;
        case 'stationHit':
          this.handleStationHit(event, ship);
          break;
      }
    }

    // Check if sector is cleared, and report that once
    if (this.enemies.length === 0 && this.enemyCountAtSpawn > 0) {
      this.enemyCountAtSpawn = 0;
      this.callbacks.onSectorCleared();
    }

    return playerDestroyed;
  }

  private enemyCountAtSpawn = 0;

  private handlePlayerHit(
    ship: ZylonShip,
    event: CollisionEvent,
    difficultyScalar: number,
  ): boolean {
    const at = event.torpedo.position.clone();
    this.torpedoPool.remove(event.torpedo);

    if (ship.godMode) {
      this.callbacks.onPlayerShieldHit(at);
      return false;
    }

    if (!ship.shieldsAreUp) {
      this.callbacks.onPlayerDestroyed('Prototype defense ship destroyed by Humon Fire');
      return true;
    }

    // Shield absorbs hit
    if (difficultyScalar > 1) {
      ship.useEnergy(5 * difficultyScalar);
    }
    ship.shieldStrength -= 5 * difficultyScalar;

    ship.takeDamage();

    this.callbacks.onPlayerShieldHit(at);
    if (!ship.shieldsAreUp) this.callbacks.onShieldsFailed();
    return false;
  }

  private handleEnemyHit(event: CollisionEvent, ship: ZylonShip): void {
    const enemy = event.target as HumonShip;
    this.torpedoPool.remove(event.torpedo);

    // Remove enemy
    const idx = this.enemies.indexOf(enemy);
    if (idx >= 0) this.enemies.splice(idx, 1);

    this.callbacks.onEnemyDestroyed(enemy, this.sector.toWorld(enemy.position));
    enemy.dispose();
  }

  private handleStationHit(event: CollisionEvent, ship: ZylonShip): void {
    this.torpedoPool.remove(event.torpedo);
    if (ship.godMode) return;
    if (this.station) {
      this.callbacks.onStationDestroyed(this.station, this.sector.toWorld(this.station.position));
      this.station.dispose();
      this.station = null;
    }
  }

  /** Enemies far away have destroyed it. Returns where the player saw it, or null if it was not there */
  loseStation(): Vector3 | null {
    if (!this.station) return null;
    const at = this.sector.toWorld(this.station.position);
    this.station.dispose();
    this.station = null;
    return at;
  }

  /** Those in flight disappear, with their trails */
  clearTorpedoes(): void {
    this.torpedoPool.clearAll();
  }

  /** Clear all sector objects (e.g. before warp or sector change) */
  clearSector(): void {
    this.clearTorpedoes();
    for (const enemy of this.enemies) {
      enemy.dispose();
    }
    this.enemies = [];
    if (this.station) {
      this.station.dispose();
      this.station = null;
    }
    this.enemyCountAtSpawn = 0;
  }

  /** Called when entering a new sector with enemies */
  setEnemyCount(count: number): void {
    this.enemyCountAtSpawn = count;
  }

  get enemyCount(): number {
    return this.enemies.length;
  }

  /** Torpedoes of enemies in flight */
  get enemyTorpedoCount(): number {
    return this.torpedoPool.humonCount;
  }

  get activeEnemies(): readonly HumonShip[] {
    return this.enemies;
  }

  get activeStation(): ZylonStation | null {
    return this.station;
  }

  /** Distance to nearest enemy, or null if no enemies in sector */
  getNearestEnemyDistance(): number | null {
    if (this.enemies.length === 0) return null;
    let minDist = Infinity;
    for (const enemy of this.enemies) {
      const dist = this.sector.toWorld(enemy.position).length();
      if (dist < minDist) minDist = dist;
    }
    return minDist;
  }

  dispose(): void {
    this.clearSector();
    this.torpedoPool.dispose();
  }
}
