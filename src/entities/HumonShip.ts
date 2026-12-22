/**
 * Enemy ship with zig-zag AI.
 * Ported from HumonShip.swift.
 *
 * Behaviour:
 *   - Spawns at random position: X(-10,10), Y(-12,12), Z(-90,-60)
 *   - Zig-zag maneuver: alternates left/right based on where the player sees it. The target is chosen in
 *     the player's view, the flight to it is in the sector, so it turns along when the ship turns
 *   - Advances toward the player (Z moves toward 0) when far away
 *   - Fires homing torpedoes at intervals of 185-800 frames
 *   - Always faces the player (look-at constraint simulated per frame)
 */

import { Space } from '@babylonjs/core/Maths/math.axis';
import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SectorObject } from '@/entities/SectorObject';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { ShipType, ObjectType } from '@/core/types';
import { Constants } from '@/core/Constants';
import { randRange } from '@/utils/MathUtils';
import { createHumonScoutModel } from '@/models/HumonScoutModel';
import { createHumonDestroyerModel } from '@/models/HumonDestroyerModel';

export enum ManeuverType {
  Zig = 'zig',
  Zag = 'zag',
  FullStop = 'fullstop',
}

export class HumonShip extends SectorObject {
  shipType: ShipType;
  shieldStrength = 100;
  currentManeuverType = ManeuverType.FullStop;
  cyclesUntilFireTorpedo: number;

  /** Whether a maneuver animation is in progress */
  private inCurrentManeuver = false;

  /** Maneuver target position, in the sector like maneuverStart */
  private maneuverTarget: Vector3 | null = null;
  private maneuverProgress = 0;
  private maneuverDuration = 0;
  private maneuverStart: Vector3 | null = null;

  /** Fly-in animation */
  private flyInProgress = 0;
  private flyInDuration = 90; // 1.5s at 60fps
  private isFlyingIn = true;

  constructor(scene: Scene, shipType: ShipType) {
    super('humonShip', scene, ObjectType.HumonShip);
    this.shipType = shipType;

    // Random spawn position
    this.position = new Vector3(
      randRange(-10, 10),
      randRange(-12, 12),
      randRange(-90, -60),
    );

    // Initial fire countdown (shorter than normal interval for quicker first shot)
    this.cyclesUntilFireTorpedo = Math.floor(randRange(30, 340));

    // Create proper model based on ship type
    if (shipType === ShipType.Destroyer) {
      createHumonDestroyerModel(scene, this);
    } else {
      createHumonScoutModel(scene, this);
    }
  }

  /**
   * Per-frame AI update. Returns true if this ship wants to fire a torpedo.
   */
  maneuver(sector: SectorObjectsNode): boolean {
    let wantsToFire = false;

    // Fly-in animation (scale from 0.1 to 1.0)
    if (this.isFlyingIn) {
      this.flyInProgress += 1;
      const t = Math.min(this.flyInProgress / this.flyInDuration, 1.0);
      const scale = 0.1 + 0.9 * t;
      this.scaling = new Vector3(scale, scale, scale);
      if (t >= 1.0) {
        this.isFlyingIn = false;
        this.scaling = Vector3.One();
      }
      return false; // Don't fire or maneuver during fly-in
    }

    // Zig-zag maneuver logic
    if (this.currentManeuverType === ManeuverType.FullStop) {
      this.startNewManeuver(sector);
    } else if (this.inCurrentManeuver && this.maneuverTarget && this.maneuverStart) {
      this.maneuverProgress += 1;
      const t = Math.min(this.maneuverProgress / this.maneuverDuration, 1.0);
      // Ease-in-ease-out interpolation
      const eased = t < 0.5
        ? 2 * t * t
        : 1 - Math.pow(-2 * t + 2, 2) / 2;
      Vector3.LerpToRef(this.maneuverStart, this.maneuverTarget, eased, this.position);

      if (t >= 1.0) {
        this.currentManeuverType = ManeuverType.FullStop;
        this.inCurrentManeuver = false;
      }
    }

    // Torpedo firing countdown
    if (this.cyclesUntilFireTorpedo <= 0) {
      wantsToFire = true;
      this.cyclesUntilFireTorpedo = Math.floor(
        randRange(Constants.minHumanShootInterval, Constants.maxHumanShootInterval),
      );
    } else {
      this.cyclesUntilFireTorpedo -= 1;
    }

    return wantsToFire;
  }

  /** Move the ship, and with it a maneuver under way. `local` is a movement in the sector */
  shift(local: Vector3): void {
    this.position.addInPlace(local);
    this.maneuverStart?.addInPlace(local);
    this.maneuverTarget?.addInPlace(local);
  }

  private startNewManeuver(sector: SectorObjectsNode): void {
    const seen = sector.toWorld(this.position);
    const maneuverSeconds = randRange(1, 4);
    this.maneuverDuration = maneuverSeconds * 60; // Convert to frames
    this.maneuverProgress = 0;
    this.maneuverStart = this.position.clone();

    const yDelta = randRange(-30, 30);
    let xDelta: number;
    let zDelta: number;

    // Z movement: advance toward player if far away, retreat if too close
    if (seen.z < -20) {
      zDelta = randRange(5, 10);
    } else {
      zDelta = randRange(-25, -10);
    }

    // Zig-zag: alternate direction based on current X position
    if (seen.x < 0) {
      this.currentManeuverType = ManeuverType.Zig;
      xDelta = randRange(20, 40);
    } else {
      this.currentManeuverType = ManeuverType.Zag;
      xDelta = randRange(-40, -20);
    }

    this.maneuverTarget = sector.toLocal(seen.add(new Vector3(xDelta, yDelta, zDelta)));

    this.inCurrentManeuver = true;
  }

  /**
   * Turn the nose to the player at the origin, upright in the player's view.
   * iOS: SCNLookAtConstraint with isGimbalLockEnabled. lookAt() points positive z at its target and
   * the models have their nose at negative z, so the target is behind the ship.
   */
  lookAtPlayer(): void {
    this.computeWorldMatrix(true);
    this.lookAt(this.getAbsolutePosition().scale(2), 0, 0, 0, Space.WORLD);
  }
}
