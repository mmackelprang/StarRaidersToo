/**
 * Particles that live in the time of the game. Babylon.js moves particles whenever it draws, also during a
 * pause. These move only with step(), once per step of the game; drawing shows them where they are.
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import type { Scene } from '@babylonjs/core/scene';
// In the bundle of the game: what Babylon.js has to fetch at the first use may come after the game has ended
import '@babylonjs/core/Shaders/particles.fragment';
import '@babylonjs/core/Shaders/particles.vertex';
import { GameClock } from '@/core/GameClock';

const TEXTURE_NAME = 'glow';
const TEXTURE_SIZE = 64;
/** Drawn after everything else. Otherwise the starry sky, which is not quite transparent, would cover particles */
export const AFTER_THE_SKY = 1;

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

/** Compile their shader before anything needs it. Call it while the game loads. Nobody sees what this makes */
export function prepareParticles(scene: Scene): void {
  const source = new Mesh('particlesToCome', scene); // Without a shape
  const particles = new GameParticles(source.name, 1, scene, source);
  scene.particleSystems.splice(scene.particleSystems.indexOf(particles), 1);
  const end = () => {
    frames.remove();
    closing.remove();
    particles.dispose();
    source.dispose();
  };
  // Asking is what makes Babylon.js compile it
  const frames = scene.onAfterRenderObservable.add(() => { if (particles.isReady()) end(); });
  const closing = scene.onDisposeObservable.add(end);
}
