/** Where the player sees the enemies, or where to turn to see them */

import type { Camera } from '@babylonjs/core/Cameras/camera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { HumonShip } from '@/entities/HumonShip';
import type { SectorObjectsNode } from '@/scene/SectorObjectsNode';

export interface Sighting {
  enemy: HumonShip;
  distance: number;
  /** On the screen, from -1 to 1: right and up are positive. Infinite if it is not in front of the camera */
  x: number;
  y: number;
  /** Its middle is on the screen */
  inView: boolean;
  /** From the crosshairs, in halves of the height of the screen */
  fromCrosshairs: number;
  /** How far it is to the right and above the line of sight. The shortest turn that brings it into view goes this way */
  right: number;
  up: number;
}

/** `camera` is that of the player's view, so all of it is right in the aft view too */
export function sightings(enemies: readonly HumonShip[], sector: SectorObjectsNode, camera: Camera): Sighting[] {
  const view = camera.getViewMatrix();
  const { m } = camera.getProjectionMatrix();
  return enemies.map((enemy) => {
    const { x: right, y: up, z } = Vector3.TransformCoordinates(sector.toWorld(enemy.position), view);
    const isAhead = -z > camera.minZ;
    const x = isAhead ? (m[0] * right) / -z : Infinity;
    const y = isAhead ? (m[5] * up) / -z : Infinity;
    return {
      enemy, x, y, right, up,
      distance: Math.hypot(right, up, z),
      inView: Math.max(Math.abs(x), Math.abs(y)) <= 1,
      fromCrosshairs: Math.hypot((x * m[5]) / m[0], y),
    };
  });
}
