/**
 * Reads a model file. In a module of its own, because the loader is large: ModelLibrary asks for it on demand.
 * Only what our files need of it: neither the other extensions nor decoders, which Babylon.js would get from its own server.
 */

import '@babylonjs/loaders/glTF/2.0/Extensions/EXT_texture_webp';
import { GLTFFileLoader } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { IGLTFLoaderData } from '@babylonjs/loaders/glTF/glTFFileLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { Scene } from '@babylonjs/core/scene';

/** `name` only tells its textures apart from those of other files */
export async function readGlb(bytes: Uint8Array, scene: Scene, name: string): Promise<AssetContainer> {
  const loader = new GLTFFileLoader();
  // Not by LoadAssetContainerAsync(), which takes from Math.random() and so would change a game that is played again
  const data = await new Promise<IGLTFLoaderData>((resolve, reject) => {
    loader.loadFile(scene, bytes, '', (read) => resolve(read as IGLTFLoaderData), undefined, true, reject, name);
  });
  return loader.loadAssetContainerAsync(scene, data, '', undefined, name);
}
