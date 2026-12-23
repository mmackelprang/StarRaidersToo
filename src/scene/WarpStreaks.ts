/**
 * Streaks of light that rush past inside the warp tunnel. Not in iOS, where only the picture is blurred.
 *
 * Several layers of thin strips along the tunnel, each layer with a speed of its own. A layer is one mesh that holds its
 * strips twice, one length apart, so it can start again after one length without a jump.
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { randRange } from '@/utils/MathUtils';

/** Units per second. The tunnel itself flies 200 */
const SPEEDS = [260, 380, 540];
const STREAKS_PER_LAYER = 28;
const LAYER_LENGTH = 400;
/** The tunnel has a radius of 15. None comes near the middle, or it would fill the view as it passes */
const NEAREST = 4.5;
const FARTHEST = 14;
const LONGEST = 60;
const SHORTEST = 20;
const HALF_WIDTH = 0.045;
/** At the head. The tail fades to nothing */
const COLOURS = [[0.35, 0.75, 1], [0.6, 0.9, 1], [0.3, 0.45, 1]];

function layer(name: string, scene: Scene): Mesh {
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < STREAKS_PER_LAYER; i++) {
    const angle = randRange(0, 2 * Math.PI);
    const radius = randRange(NEAREST, FARTHEST);
    const head = randRange(-LAYER_LENGTH, 0);
    const tail = head - randRange(SHORTEST, LONGEST);
    const [red, green, blue] = COLOURS[i % COLOURS.length];
    const [x, y] = [radius * Math.cos(angle), radius * Math.sin(angle)];
    const [aside, up] = [-HALF_WIDTH * Math.sin(angle), HALF_WIDTH * Math.cos(angle)]; // Its flat side to the player
    for (const copy of [0, -LAYER_LENGTH]) {
      const first = positions.length / 3;
      for (const [z, light] of [[head, 1], [tail, 0]]) {
        positions.push(x - aside, y - up, z + copy, x + aside, y + up, z + copy);
        for (let side = 0; side < 2; side++) colors.push(red, green, blue, light);
      }
      indices.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  const mesh = new Mesh(name, scene);
  Object.assign(new VertexData(), { positions, colors, indices }).applyToMesh(mesh);
  mesh.hasVertexAlpha = true;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.isVisible = false;
  return mesh;
}

export class WarpStreaks {
  private readonly material: StandardMaterial;
  private readonly layers: Mesh[];

  constructor(scene: Scene) {
    this.material = new StandardMaterial('warpStreaks', scene);
    this.material.disableLighting = true;
    this.material.emissiveColor = Color3.White();
    this.material.backFaceCulling = false;
    this.material.alphaMode = Constants.ALPHA_ADD;
    this.layers = SPEEDS.map((_, i) => {
      const mesh = layer(`warpStreaks${i}`, scene);
      mesh.material = this.material;
      return mesh;
    });
  }

  set visible(visible: boolean) {
    for (const mesh of this.layers) mesh.isVisible = visible;
  }

  /** Where they are after so many seconds of the warp */
  show(seconds: number): void {
    this.layers.forEach((mesh, i) => { mesh.position.z = (seconds * SPEEDS[i]) % LAYER_LENGTH; });
  }

  dispose(): void {
    for (const mesh of this.layers) mesh.dispose();
    this.material.dispose();
  }
}
