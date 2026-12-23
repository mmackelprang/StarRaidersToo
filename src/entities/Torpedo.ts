/**
 * Torpedo entity — both Zylon (player, ballistic) and Humon (enemy, homing).
 * Ported from Torpedo.swift.
 *
 * Zylon torpedoes travel in a straight line from where they are fired.
 * Humon torpedoes home toward the player (origin) each frame:
 *   pos.x -= pos.x / 13
 *   pos.y -= pos.y / 13
 *   pos.z += 0.6
 */

import { Scene } from '@babylonjs/core/scene';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { TorpType } from '@/core/types';
import { Constants } from '@/core/Constants';
import { TorpedoModel } from '@/models/TorpedoModel';
import type { GameParticles } from '@/particles/GameParticles';
import { createHumonTorpedoTrail, createZylonTorpedoTrail } from '@/particles/TorpedoTrail';

export class Torpedo extends TransformNode {
  age = 0;
  /** Steps after which it is gone. Longer for one that follows an enemy, see Homing */
  lifespan: number = Constants.torpedoLifespan;
  torpType: TorpType;

  /** Velocity vector (units per frame) */
  velocity: Vector3;

  private model: TorpedoModel;
  private trail: GameParticles;

  constructor(scene: Scene, torpType: TorpType, position: Vector3, velocity: Vector3) {
    super(torpType === TorpType.Zylon ? 'torpedo' : 'Humon torpedo', scene);
    this.torpType = torpType;
    this.velocity = velocity;
    this.position = position.clone();

    this.model = new TorpedoModel(this, torpType === TorpType.Humon);
    this.model.show(0, this.nextMove());

    const createTrail = torpType === TorpType.Zylon ? createZylonTorpedoTrail : createHumonTorpedoTrail;
    this.trail = createTrail(scene, this.model.ball);
  }

  /** From 0 to 1: how small the flames are */
  get quiet(): number {
    return this.model.quiet;
  }

  set quiet(quiet: number) {
    this.model.quiet = quiet;
  }

  /** Where it goes in the next step */
  private nextMove(): Vector3 {
    if (this.torpType === TorpType.Zylon) return this.velocity; // Ballistic
    // Homing correction toward origin (player position)
    return new Vector3(
      -this.position.x / Constants.torpedoCorrectionSpeedDivider,
      -this.position.y / Constants.torpedoCorrectionSpeedDivider,
      Constants.torpedoSpeed,
    );
  }

  /**
   * Per-frame update. Returns true if the torpedo is still alive.
   */
  update(): boolean {
    this.age += 1;

    const move = this.nextMove();
    this.position.addInPlace(move);
    this.model.show(this.age, move);
    this.trail.step();

    // Fade and expire at end of lifespan
    if (this.age >= this.lifespan) {
      return false;
    }

    return true;
  }

  dispose(): void {
    this.trail.dispose();
    super.dispose(); // With the model
  }
}
