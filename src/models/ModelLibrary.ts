/**
 * The detailed ships and the station of the iOS game, made by tools/scn2glb.py.
 *
 * They come in the background, one set for each scene. Every ship that shows one shares its geometry, materials and
 * textures with the others. They stay until the scene ends, whatever a ship disposes of.
 */

import type { AssetContainer } from '@babylonjs/core/assetContainer';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Progress } from '@/core/Loading';

export const MODEL_KINDS = ['scout', 'fighter', 'destroyer', 'station'] as const;
export type ModelKind = (typeof MODEL_KINDS)[number];

const MODEL_BASE = 'models/';

/** `turned`: its nose is at positive z in the file, and must be in front. The others look the same from both sides */
const PLACING: Record<ModelKind, { scale: number; turned: boolean }> = {
  scout: { scale: 1, turned: true },
  fighter: { scale: 10 / 15.47, turned: true }, // iOS never shows it. So it is as wide as the box that torpedoes hit there
  destroyer: { scale: 1, turned: false },
  station: { scale: 0.5, turned: false }, // iOS: spawnStarbase()
};

/** What the ships are copies of. Nobody sees these */
const originals = new WeakMap<Scene, Map<ModelKind, Mesh[]>>();

/** A copy of a mesh that can go without taking away what it shares with the others */
class SharedMesh extends Mesh {
  constructor(source: Mesh, parent: TransformNode) {
    super(source.name, source.getScene(), parent, source);
    this.rotationQuaternion = null; // The loader sets one, and then `rotation` would do nothing
  }

  override dispose(doNotRecurse?: boolean): void {
    super.dispose(doNotRecurse, false);
  }
}

async function loadModel(scene: Scene, kind: ModelKind, signal: AbortSignal): Promise<void> {
  const response = await fetch(`${MODEL_BASE}${kind}.glb`, { signal });
  if (!response.ok) throw new Error(`${response.status} for the model ${kind}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const { readGlb } = await import('./readGlb');
  signal.throwIfAborted();
  const container = await readGlb(bytes, scene, kind);
  signal.throwIfAborted();
  const meshes = hide(container);
  // The first ship would make the game stutter if it had to wait for its shader
  await Promise.all(meshes.map((mesh) => mesh.material!.forceCompilationAsync(mesh)));
  signal.throwIfAborted();
  originals.get(scene)!.set(kind, meshes);
}

/** Puts it into the scene, where nobody sees it, and returns the meshes that have a shape */
function hide(container: AssetContainer): Mesh[] {
  for (const mesh of container.meshes) if (!mesh.parent) mesh.setEnabled(false);
  container.addAllToScene();
  return container.meshes.filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
}

export const ModelLibrary = {
  /**
   * Load all models, however long it takes, and return the names of those that failed. It never rejects. Each model
   * can be used as soon as it is there. Nobody should wait for this: without a model, there is a simple shape
   */
  async load(scene: Scene, onProgress: Progress = () => {}): Promise<string[]> {
    const models = new Map<ModelKind, Mesh[]>();
    originals.set(scene, models);
    const closing = new AbortController();
    scene.onDisposeObservable.addOnce(() => closing.abort());

    let done = 0;
    onProgress(done, MODEL_KINDS.length);
    await Promise.all(MODEL_KINDS.map(async (kind) => {
      await loadModel(scene, kind, closing.signal).catch(() => {});
      onProgress(++done, MODEL_KINDS.length);
    }));
    return MODEL_KINDS.filter((kind) => !models.has(kind));
  },

  /** Give this node the shape of a model. False if that is not there: then it needs a simple one */
  attach(kind: ModelKind, parent: TransformNode): boolean {
    const meshes = originals.get(parent.getScene())?.get(kind);
    if (!meshes) return false;
    const { scale, turned } = PLACING[kind];
    for (const mesh of meshes) {
      const shared = new SharedMesh(mesh, parent);
      shared.scaling.setAll(scale);
      if (turned) shared.rotation.y = Math.PI;
    }
    return true;
  },

  /** The models that can be used now */
  loaded(scene: Scene): ModelKind[] {
    return [...(originals.get(scene)?.keys() ?? [])];
  },

  /** Does this node show a model from here, not a simple shape? */
  isShownBy(node: TransformNode): boolean {
    return node.getChildMeshes().some((mesh) => mesh instanceof SharedMesh);
  },
};
