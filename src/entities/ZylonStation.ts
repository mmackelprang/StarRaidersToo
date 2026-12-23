/**
 * Zylon space station — provides repair services.
 * Ported from ZylonGameViewController starbase logic.
 *
 * The station rotates slowly (360 degrees per 90 seconds).
 * EntitySpawner runs the repair.
 */

import { Scene } from '@babylonjs/core/scene';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SectorObject } from '@/entities/SectorObject';
import { ObjectType } from '@/core/types';
import { createModel } from '@/models/createModel';

export class ZylonStation extends SectorObject {
  /** Rotation speed: 360 degrees / 90 seconds = 4 deg/s ≈ 0.0698 rad/s */
  private static readonly ROTATION_SPEED = (2 * Math.PI) / 90;

  private angle = 0;

  constructor(scene: Scene) {
    super('zylonStation', scene, ObjectType.ZylonStation);

    // It keeps this shape for the whole visit, even if the detailed one comes meanwhile: the player looks straight at it
    createModel('station', this);

    this.position = new Vector3(0, 0, -50);
  }

  /**
   * Per-frame update — rotate the station slowly around its own axis, which stays upright for the player.
   * iOS: SCNLookAtConstraint with isGimbalLockEnabled. `upright` is SectorObjectsNode.upright() of now.
   */
  update(deltaSeconds: number, upright: Quaternion): void {
    this.angle += ZylonStation.ROTATION_SPEED * deltaSeconds;
    this.rotationQuaternion = upright.multiply(Quaternion.RotationAxis(Vector3.UpReadOnly, this.angle));
  }
}
