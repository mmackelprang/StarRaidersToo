import { afterEach, describe, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { createEnvironment } from '@/scene/Environment';
import { fakeEngineModule } from '../helpers/engine';

let scene: Scene;
const create = () => {
  scene = new Scene(new (fakeEngineModule().Engine)({} as HTMLCanvasElement));
  scene.useRightHandedSystem = true;
  return createEnvironment(scene);
};
afterEach(() => { scene.getEngine().dispose(); });

describe('What metal reflects', () => {
  it('is nowhere black, and brightest above and on the side of the player', () => {
    const sides = create().getInternalTexture()!._bufferViewArray as Uint8Array[];
    const [right, left, up, down, , ] = sides.map((side) => side.reduce((sum, value) => sum + value, 0) / side.length);
    expect(up).toBeGreaterThan(1.3 * down);
    expect(right).toBeGreaterThan(down);
    expect(left).toBeGreaterThan(down);
    expect(Math.min(...sides.map((side) => Math.min(...side)))).toBeGreaterThan(30);
    // The cube counts z the other way round, so its back is behind the player
    const [front, back] = sides.slice(4).map((side) => side.reduce((sum, value) => sum + value, 0));
    expect(back).toBeGreaterThan(1.08 * front);
  });

  it('comes with the light that dull surfaces get from it, so that nothing has to be read back', () => {
    const light = create().sphericalPolynomial!;
    expect(light.y.length()).toBeGreaterThan(0);
    expect(Vector3.Dot(light.y, Vector3.One())).toBeGreaterThan(0);
  });
});
