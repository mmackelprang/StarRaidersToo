/** The shape of a ship or a station: the detailed model if it is there, or else a simple one made of boxes and balls */

import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { createHumonDestroyerModel } from '@/models/HumonDestroyerModel';
import { createHumonScoutModel } from '@/models/HumonScoutModel';
import { type ModelKind, ModelLibrary } from '@/models/ModelLibrary';
import { createZylonStationModel } from '@/models/ZylonStationModel';

const SIMPLE: Record<ModelKind, (scene: Scene, parent: TransformNode) => void> = {
  scout: createHumonScoutModel,
  fighter: createHumonScoutModel,
  destroyer: createHumonDestroyerModel,
  station: createZylonStationModel,
};

/** It keeps this shape. A better one that comes later is for the next ship, because a change in full view looks like a fault */
export function createModel(kind: ModelKind, parent: TransformNode): void {
  if (!ModelLibrary.attach(kind, parent)) SIMPLE[kind](parent.getScene(), parent);
}
