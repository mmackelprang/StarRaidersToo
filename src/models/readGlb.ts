/**
 * Reads a model file. In a module of its own, because the loader is large: ModelLibrary asks for it on demand.
 * Only what our files need of it: neither the other extensions nor decoders, which Babylon.js would get from its own server.
 */

// The shaders of its materials. Babylon.js would fetch them at the first use, and compile them even if the game was closed meanwhile
import '@babylonjs/core/Shaders/pbr.fragment';
import '@babylonjs/core/Shaders/pbr.vertex';
import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { IGLTFLoaderData } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';

/**
 * Its meshes, those without a parent first hidden. They belong to the scene from the first moment on, not to a container
 * of the loader, so that the scene takes along even half a model when it ends. After the signal nothing new is made.
 * `name` only tells its textures apart from those of other files.
 */
export async function readGlb(bytes: Uint8Array, scene: Scene, name: string, signal: AbortSignal): Promise<AbstractMesh[]> {
  signal.throwIfAborted();
  const loader = new GLTFFileLoader();
  signal.addEventListener('abort', () => loader.dispose(), { once: true });
  // Not by ImportMeshAsync(), which takes from Math.random() and so would change a game that is played again
  const data = await new Promise<IGLTFLoaderData>((resolve, reject) => {
    loader.loadFile(scene, bytes, '', (read) => resolve(read as IGLTFLoaderData), undefined, true,
      (_, reason) => reject(reason ?? new Error('not a model file')), name);
  });
  signal.throwIfAborted();
  const { meshes } = await loader.importMeshAsync(null, scene, data, '', undefined, name);
  // At once, before the next picture
  for (const mesh of meshes) if (!mesh.parent) mesh.setEnabled(false);
  return meshes;
}
