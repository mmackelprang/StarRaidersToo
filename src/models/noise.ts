/** Clouds of numbers without seams, made in code, from which shaders make flames and lightning */

import { Constants } from '@babylonjs/core/Engines/constants';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

export const NOISE_SIZE = 128;
/** For red, green, blue and alpha: spots along an edge. Blue is fine, the others are different coarse ones */
const SPOTS = [4, 4, 16, 5];
/** Each layer has twice as many spots as the one before, and half the weight */
const LAYERS = 3;

const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

/** One layer of Perlin noise, about -0.7 to 0.7, that goes on at the other side of each edge */
function layer(spots: number, random: () => number): (x: number, y: number) => number {
  const slopes = Array.from({ length: spots * spots }, () => 2 * Math.PI * random()).map((a) => [Math.cos(a), Math.sin(a)]);
  return (x, y) => {
    const [px, py] = [x * spots, y * spots];
    const [left, top] = [Math.floor(px), Math.floor(py)];
    const [dx, dy] = [px - left, py - top];
    const from = (i: number, j: number) => {
      const [sx, sy] = slopes[((top + j) % spots) * spots + (left + i) % spots];
      return sx * (dx - i) + sy * (dy - j);
    };
    const [u, v] = [smooth(dx), smooth(dy)];
    const [upper, lower] = [0, 1].map((j) => from(0, j) + u * (from(1, j) - from(0, j)));
    return upper + v * (lower - upper);
  };
}

let pixels: Uint8Array | undefined;

/** Every channel is grey on average, and black or white at one spot at least. The same for every game, so computed once */
export function noisePixels(): Uint8Array {
  if (pixels) return pixels;
  let state = 1;
  const random = () => { state = (state * 48271) % 2147483647; return state / 2147483647; }; // Not the one of the game
  pixels = new Uint8Array(4 * NOISE_SIZE ** 2);
  for (const [channel, spots] of SPOTS.entries()) {
    const layers = Array.from({ length: LAYERS }, (_, i) => layer(spots * 2 ** i, random));
    const values = Array.from({ length: NOISE_SIZE ** 2 }, (_, i) => layers.reduce((sum, at, l) =>
      sum + at((i % NOISE_SIZE + 0.5) / NOISE_SIZE, (Math.floor(i / NOISE_SIZE) + 0.5) / NOISE_SIZE) / 2 ** l, 0));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const most = values.reduce((max, value) => Math.max(max, Math.abs(value - mean)), 0);
    values.forEach((value, i) => { pixels![4 * i + channel] = Math.round(127.5 + 127.5 * (value - mean) / most); });
  }
  return pixels;
}

export function createNoise(scene: Scene): RawTexture {
  const texture = new RawTexture(noisePixels(), NOISE_SIZE, NOISE_SIZE, Constants.TEXTUREFORMAT_RGBA, scene,
    true, false, Texture.TRILINEAR_SAMPLINGMODE);
  texture.name = 'noise';
  texture.wrapU = texture.wrapV = Texture.WRAP_ADDRESSMODE;
  return texture;
}
