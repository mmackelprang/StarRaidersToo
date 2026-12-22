/**
 * Babylon.js scene creation, matching ZylonGameViewController.setupView() + setupScene().
 */

import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { createEnvironment } from '@/scene/Environment';
import { createReflectionTable } from '@/scene/ReflectionTable';

export interface SceneContext {
  engine: Engine;
  scene: Scene;
  canvas: HTMLCanvasElement;
  /** Ends the engine with everything in the scene, and stops following the window */
  dispose(): void;
}

/**
 * Babylon.js gets some shaders a moment after a material asks for them, and compiles them even if the engine has ended
 * meanwhile. All games draw on the same canvas and so in the same WebGL context, where such a program would stay for good
 */
class TidyEngine extends Engine {
  override createShaderProgram(...args: Parameters<Engine['createShaderProgram']>): WebGLProgram {
    // Later, because Babylon.js still looks at it
    if (this.isDisposed) setTimeout(() => this._deletePipelineContext(args[0]));
    return super.createShaderProgram(...args);
  }
}

export function createScene(canvas: HTMLCanvasElement): SceneContext {
  const engine = new TidyEngine(canvas, true, {
    preserveDrawingBuffer: true,
    stencil: true,
  });

  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 1);
  scene.collisionsEnabled = true;
  // As in SceneKit: with x to the right and y up, negative z is ahead. Set it before creating anything:
  // meshes and cameras look at it when they are made
  scene.useRightHandedSystem = true;

  // Ambient light for PBR materials — subtle fill from above-right
  const light = new HemisphericLight('ambientLight', new Vector3(0.3, 1, -0.5), scene);
  light.intensity = 0.8;
  light.diffuse = new Color3(0.9, 0.9, 1.0);
  light.groundColor = new Color3(0.05, 0.05, 0.15);

  scene.environmentTexture = createEnvironment(scene);
  scene.environmentBRDFTexture = createReflectionTable(scene); // Before any PBR material, or Babylon.js makes its own

  // Handle window resize
  const listeners = new AbortController();
  window.addEventListener('resize', () => {
    engine.resize();
  }, { signal: listeners.signal });

  const dispose = () => {
    listeners.abort();
    engine.dispose();
  };

  return { engine, scene, canvas, dispose };
}
