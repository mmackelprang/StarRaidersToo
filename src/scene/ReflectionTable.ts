/**
 * How much light a surface reflects, by the angle one looks at it and by its roughness. Every PBR material needs it.
 *
 * Babylon.js brings its own as a picture, and decodes it on the graphics card a moment later. If the game was closed in
 * that moment, the decoding failed with an error nobody can catch. This one is there at once: nothing is left to do later.
 * The formula is that of the picture (split sum, GGX, height-correlated Smith).
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

/** Entries for the angle and for the roughness. The values between them are blended */
export const TABLE_SIZE = 32;
/** The facets of a rough surface that count: so many directions around it, and so many slopes */
const TURNS = 8;
const SLOPES = 32;
const FACETS = TURNS * SLOPES;

/** For a surface that reflects nothing head-on, and for one that reflects everything. Both from 0 to 1 */
export function reflection(cosine: number, roughness: number): [atEdge: number, full: number] {
  const alpha = Math.max(roughness * roughness, 1e-4);
  const a2 = alpha * alpha;
  const sine = Math.sqrt(1 - cosine * cosine);
  let [atEdge, full] = [0, 0];
  for (let i = 0; i < FACETS; i++) {
    // Slopes that more facets have are closer together. One half of the turns is enough, the other is its mirror image
    const [turn, height] = [Math.PI * (i % TURNS + 0.5) / TURNS, (Math.floor(i / TURNS) + 0.5) / SLOPES];
    const facetCosine = Math.sqrt((1 - height) / (1 + (a2 - 1) * height));
    const facetSine = Math.sqrt(1 - facetCosine * facetCosine);
    const toFacet = sine * facetSine * Math.cos(turn) + cosine * facetCosine;
    const lightCosine = 2 * toFacet * facetCosine - cosine;
    if (lightCosine <= 0 || toFacet <= 0) continue;
    const shadowing = 0.5 / (lightCosine * Math.sqrt(cosine * cosine * (1 - a2) + a2)
      + cosine * Math.sqrt(lightCosine * lightCosine * (1 - a2) + a2));
    const seen = shadowing * 4 * toFacet * lightCosine / facetCosine;
    atEdge += (1 - toFacet) ** 5 * seen;
    full += seen;
  }
  return [atEdge / FACETS, full / FACETS];
}

let pixels: Uint8Array | undefined;

/** The same for every game, so computed once */
function paint(): Uint8Array {
  const table = new Uint8Array(4 * TABLE_SIZE * TABLE_SIZE);
  for (let i = 0; i < TABLE_SIZE * TABLE_SIZE; i++) {
    const [cosine, roughness] = [i % TABLE_SIZE, Math.floor(i / TABLE_SIZE)].map((at) => (at + 0.5) / TABLE_SIZE);
    table.set([...reflection(cosine, roughness), 0, 1].map((value) => Math.round(255 * Math.min(1, value))), 4 * i);
  }
  return table;
}

export function createReflectionTable(scene: Scene): RawTexture {
  pixels ??= paint();
  const texture = new RawTexture(pixels, TABLE_SIZE, TABLE_SIZE, Constants.TEXTUREFORMAT_RGBA, scene,
    false, false, Texture.BILINEAR_SAMPLINGMODE);
  texture.name = 'reflectionTable';
  texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}
