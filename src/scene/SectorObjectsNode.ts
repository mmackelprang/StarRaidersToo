/**
 * The pivoting container node that holds the sector content (stars, enemies, station). Torpedoes have no parent.
 *
 * KEY PARADIGM: The player ship sits at the origin and does NOT move.
 * Instead, this node rotates around the ship to simulate steering.
 * Joystick input is converted to rotation applied to this node.
 *
 * Ported from:
 * - ZylonGameViewController.swift: sectorObjectsNode (SCNNode)
 * - UtilityFunctions.swift lines 264-272: rotate() helper
 * - ZylonGameViewController.swift lines 1219-1239: turnShip()
 *
 * The SceneKit rotate() function works by:
 *   1. Creating a rotation matrix from axis + angle
 *   2. Multiplying it with the node's world transform
 *   3. Converting back to local space if parented
 *
 * In Babylon.js, we achieve the same by multiplying rotation quaternions
 * in world space, which is equivalent to the SCNMatrix4Mult approach.
 */

import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import { Quaternion, Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';

export class SectorObjectsNode {
  readonly node: TransformNode;

  constructor(scene: Scene) {
    this.node = new TransformNode('sectorObjectsNode', scene);
    // Initialize with identity rotation quaternion (required for quaternion-based rotation)
    this.node.rotationQuaternion = Quaternion.Identity();
  }

  /**
   * Where the player sees a position of the sector: x is right, y is up, negative z is ahead.
   * Children of `node` have local positions. Torpedoes, and everything that depends on what is
   * ahead, use this one.
   */
  toWorld(local: Vector3): Vector3 {
    return Vector3.TransformCoordinates(local, this.node.computeWorldMatrix(true));
  }

  /** The opposite of toWorld(). The node never leaves the origin, so this converts movements too */
  toLocal(world: Vector3): Vector3 {
    return Vector3.TransformCoordinates(world, Matrix.Invert(this.node.computeWorldMatrix(true)));
  }

  /** The rotation in the sector of something that the player sees upright */
  upright(): Quaternion {
    return Quaternion.Inverse(this.node.rotationQuaternion ?? Quaternion.Identity());
  }

  /**
   * Rotate around an axis of the player's view by a given angle (radians), however the sector is turned.
   * This matches the SceneKit rotate() pattern:
   *   SCNMatrix4Mult(node.worldTransform, SCNMatrix4MakeRotation(angle, axis))
   *
   * We multiply the incremental rotation into the current world rotation.
   * Since sectorObjectsNode is a root-level child (no parent transform),
   * world and local are the same.
   */
  rotate(axis: Vector3, angle: number): void {
    if (Math.abs(angle) < 1e-8) return;

    const incrementalRotation = Quaternion.RotationAxis(axis, angle);
    const currentRotation = this.node.rotationQuaternion ?? Quaternion.Identity();

    // The right one applies first, unlike in SCNMatrix4Mult(worldTransform, rotationMatrix). The other way
    // round this would be an axis of the sector: after half a turn, up would be down
    this.node.rotationQuaternion = incrementalRotation.multiply(currentRotation);
  }

  /**
   * Apply joystick input to rotate the sector objects.
   * Ported from ZylonGameViewController.turnShip() lines 1219-1239.
   *
   * @param xThrust - rotation around X axis (pitch)
   * @param yThrust - rotation around Y axis (yaw)
   */
  applyJoystickInput(xThrust: number, yThrust: number): void {
    this.rotate(new Vector3(1, 0, 0), xThrust);
    this.rotate(new Vector3(0, 1, 0), yThrust);
  }
}
