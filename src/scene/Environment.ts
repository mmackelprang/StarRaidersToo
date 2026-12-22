/**
 * What metal reflects. Without it the metal of ships would be black, because space is.
 *
 * As on iOS, where the light comes from the camera, most of it comes from behind the player. A soft light from above
 * shapes the ships, and a weak one from below keeps every side visible. Only PBR materials use this, so stars,
 * torpedoes and the warp tunnel look the same with it. It is computed here: no file, and no other server.
 */

import { Constants } from '@babylonjs/core/Engines/constants';
import '@babylonjs/core/Materials/Textures/baseTexture.polynomial';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial';
import type { Scene } from '@babylonjs/core/scene';

/** Pixels along an edge. The picture is so soft that more would show nothing new */
const SIZE = 32;

/** Colours and directions as the player sees them: x right, y up, z towards the player */
const FROM_ABOVE = new Color3(0.42, 0.46, 0.55);
const FROM_BELOW = new Color3(0.07, 0.07, 0.1);
const LAMP = new Color3(0.6, 0.57, 0.52);
const LAMP_AT = new Vector3(0.35, 0.6, 0.72).normalize();
/** How narrow the lamp is */
const LAMP_FOCUS = 5;

function lightFrom(direction: Vector3): Color3 {
  const lamp = Math.max(0, Vector3.Dot(direction, LAMP_AT)) ** LAMP_FOCUS;
  return Color3.Lerp(FROM_BELOW, FROM_ABOVE, (direction.y + 1) / 2).add(LAMP.scale(lamp));
}

/** The sides of a cube: where each looks, and where its pictures go to the right and down */
const SIDES = {
  right: [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  left: [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  up: [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  down: [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
  front: [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
  back: [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
} as const;

function paint([ahead, right, down]: (typeof SIDES)[keyof typeof SIDES]): Uint8Array {
  const pixels = new Uint8Array(4 * SIZE * SIZE);
  for (let i = 0; i < SIZE * SIZE; i++) {
    const [u, v] = [i % SIZE, Math.floor(i / SIZE)].map((at) => (2 * at + 1) / SIZE - 1);
    const [x, y, z] = [0, 1, 2].map((axis) => ahead[axis] + u * right[axis] + v * down[axis]);
    const colour = lightFrom(new Vector3(x, y, -z).normalize()).toGammaSpace(); // Cubes are left-handed
    pixels.set([colour.r, colour.g, colour.b, 1].map((value) => Math.round(255 * Math.min(1, value))), 4 * i);
  }
  return pixels;
}

export function createEnvironment(scene: Scene): RawCubeTexture {
  const [right, left, up, down, front, back] = Object.values(SIDES).map(paint);
  const [format, type] = [Constants.TEXTUREFORMAT_RGBA, Constants.TEXTURETYPE_UNSIGNED_BYTE];
  const texture = new RawCubeTexture(scene, [right, left, up, down, front, back], SIZE, format, type,
    true, false, Constants.TEXTURE_TRILINEAR_SAMPLINGMODE);
  texture.name = 'environment';
  texture.gammaSpace = true;
  // Otherwise Babylon.js would read the picture back from the graphics card
  texture.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial(
    { right, left, up, down, front, back, size: SIZE, format, type, gammaSpace: true });
  return texture;
}
