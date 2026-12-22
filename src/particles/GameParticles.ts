/**
 * Particles that live in the time of the game. Babylon.js moves particles whenever it draws, also during a
 * pause. These move only with step(), once per step of the game; drawing shows them where they are.
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
import { GameClock } from '@/core/GameClock';

const TEXTURE_NAME = 'glow';
const TEXTURE_SIZE = 64;
/** Drawn after everything else. Otherwise the starry sky, which is not quite transparent, would cover particles */
const AFTER_THE_SKY = 1;

/** A soft white spot, brightest in the middle, like star.png of iOS. All particles of a scene share it */
function glowTexture(scene: Scene): RawTexture {
  const existing = scene.getTextureByName(TEXTURE_NAME);
  if (existing) return existing as RawTexture;

  const pixels = new Uint8Array(4 * TEXTURE_SIZE ** 2).fill(255);
  const middle = (TEXTURE_SIZE - 1) / 2;
  for (let y = 0; y < TEXTURE_SIZE; y++) {
    for (let x = 0; x < TEXTURE_SIZE; x++) {
      const inside = Math.max(0, 1 - Math.hypot(x - middle, y - middle) / middle);
      pixels[4 * (y * TEXTURE_SIZE + x) + 3] = 255 * inside ** 1.5;
    }
  }
  const texture = RawTexture.CreateRGBATexture(
    pixels, TEXTURE_SIZE, TEXTURE_SIZE, scene, true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  );
  texture.name = TEXTURE_NAME;
  return texture;
}

export class GameParticles extends ParticleSystem {
  /** Particles start at `source`, which may be the child of a node that turns */
  constructor(name: string, capacity: number, scene: Scene, protected readonly source: AbstractMesh) {
    super(name, capacity, scene);
    this.emitter = source;
    this.particleTexture = glowTexture(scene);
    this.blendMode = ParticleSystem.BLENDMODE_ADD;
    this.renderingGroupId = AFTER_THE_SKY;
    scene.setRenderingAutoClearDepthStencil(AFTER_THE_SKY, false); // Ships still hide what is behind them
    this.updateSpeed = 0; // No time passes while drawing
  }

  /** Call it in every step of the game */
  step(): void {
    // Babylon.js would do this only once per frame
    this.source.parent?.computeWorldMatrix(true);
    this.source.computeWorldMatrix(true);
    this.updateSpeed = GameClock.STEP;
    this.animate(true);
    this.updateSpeed = 0;
  }

  /** The others still need the texture. It ends with the scene */
  override dispose(): void {
    super.dispose(false);
  }
}
