/**
 * Zylon space station — provides repair services.
 * Ported from ZylonGameViewController starbase logic.
 *
 * The station rotates slowly (360 degrees per 90 seconds).
 * EntitySpawner runs the repair.
 */

import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { SectorObject } from '@/entities/SectorObject';
import { ObjectType } from '@/core/types';
import { createZylonStationModel } from '@/models/ZylonStationModel';

export class ZylonStation extends SectorObject {
  /** Rotation speed: 360 degrees / 90 seconds = 4 deg/s ≈ 0.0698 rad/s */
  private static readonly ROTATION_SPEED = (2 * Math.PI) / 90;

  constructor(scene: Scene) {
    super('zylonStation', scene, ObjectType.ZylonStation);

    createZylonStationModel(scene, this);

    this.position = new Vector3(0, 0, -50);
  }

  /** Per-frame update — rotate the station slowly around its own axis */
  update(deltaSeconds: number): void {
    this.rotate(Vector3.UpReadOnly, ZylonStation.ROTATION_SPEED * deltaSeconds);
  }
}
