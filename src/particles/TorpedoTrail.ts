/**
 * The glowing trails of torpedoes: cyan behind those of the player, orange-red behind those of enemies.
 *
 * iOS (Torpedo.scnp, HumonTorpedo.scnp) surrounds a torpedo with 700 sparks that fly along with it. Here a tenth
 * of them stay behind in space.
 */

import { Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { GameParticles } from '@/particles/GameParticles';

const LONGEST_LIFE = 0.3;
const PER_SECOND = 240;

/** Follows the torpedo by itself. Call step() after the torpedo has moved */
class TorpedoTrail extends GameParticles {
  /** Where the torpedo was one step ago */
  private readonly before: Vector3;

  constructor(name: string, scene: Scene, torpedo: AbstractMesh, bright: Color4, dark: Color4) {
    super(name, Math.ceil(PER_SECOND * LONGEST_LIFE), scene, torpedo);
    torpedo.parent?.computeWorldMatrix(true);
    torpedo.computeWorldMatrix(true);
    this.before = torpedo.getAbsolutePosition().clone();
    // Anywhere on the way of the last step, or a fast torpedo would leave separate dots
    this.startPositionFunction = (_, position) => {
      Vector3.LerpToRef(this.before, torpedo.getAbsolutePosition(), Math.random(), position);
    };
    this.emitRate = PER_SECOND;
    this.minLifeTime = 0.1;
    this.maxLifeTime = LONGEST_LIFE;
    this.minEmitPower = 0;
    this.maxEmitPower = 1.5;
    this.direction1 = new Vector3(-1, -1, -1);
    this.direction2 = new Vector3(1, 1, 1);
    this.color1 = bright;
    this.color2 = dark;
    this.colorDead = new Color4(dark.r, dark.g, dark.b, 0);
    this.addSizeGradient(0, 0.4);
    this.addSizeGradient(1, 0.08);
    this.start();
  }

  override step(): void {
    super.step();
    this.before.copyFrom(this.source.getAbsolutePosition());
  }
}

export function createZylonTorpedoTrail(scene: Scene, torpedo: AbstractMesh): GameParticles {
  return new TorpedoTrail('zylonTrail', scene, torpedo, new Color4(0.4, 0.85, 1, 0.6), new Color4(0, 0.35, 1, 0.6));
}

export function createHumonTorpedoTrail(scene: Scene, torpedo: AbstractMesh): GameParticles {
  return new TorpedoTrail('humonTrail', scene, torpedo, new Color4(1, 0.6, 0.2, 1), new Color4(1, 0.1, 0, 1));
}
