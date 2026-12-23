import { describe, it, expect, vi } from 'vitest';
import type { Scene } from '@babylonjs/core/scene';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Constants } from '@/core/Constants';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { StarfieldManager } from '@/scene/StarfieldManager';
import { createTestScene } from '../helpers/scene';

/** Where the player sees each star */
function starsSeen(scene: Scene): Vector3[] {
  return Array.from({ length: Constants.numberOfStars }, (_, i) => {
    const star = scene.getMeshByName(`star_${i}`)!;
    star.computeWorldMatrix(true);
    return star.getAbsolutePosition().clone();
  });
}

describe.each([
  ['not turned', 0],
  ['turned by a quarter', Math.PI / 2],
  ['turned to the back', Math.PI],
])('Stars, sector %s', (_, angle) => {
  function setUp() {
    const scene = createTestScene();
    const sector = new SectorObjectsNode(scene);
    const starfield = new StarfieldManager(scene, sector);
    sector.applyJoystickInput(0, angle);
    return { scene, starfield };
  }

  it('stream towards the player', () => {
    const { scene, starfield } = setUp();
    const before = starsSeen(scene);
    starfield.updateStars(5);
    const after = starsSeen(scene);
    const flying = before.map((from, i) => ({ from, to: after[i] })).filter(({ from }) => from.z < 397);
    expect(flying.length).toBeGreaterThan(50);
    for (const { from, to } of flying) {
      expect(to.x).toBeCloseTo(from.x, 3);
      expect(to.y).toBeCloseTo(from.y, 3);
      expect(to.z).toBeCloseTo(from.z + 5 * 0.4, 3);
    }
  });

  it('start again far ahead after passing the player', () => {
    const { scene, starfield } = setUp();
    // Far enough for every star to pass, and to land at a new place
    starfield.updateStars(2500);
    for (const { x, y, z } of starsSeen(scene)) {
      expect(Math.abs(x)).toBeLessThanOrEqual(200.01);
      expect(Math.abs(y)).toBeLessThanOrEqual(200.01);
      expect(z).toBeGreaterThanOrEqual(-600.01);
      expect(z).toBeLessThanOrEqual(-399.99);
    }
  });
});

it('a step converts the movement once, and not every star back and forth', () => {
  const scene = createTestScene();
  const sector = new SectorObjectsNode(scene);
  const starfield = new StarfieldManager(scene, sector);
  starfield.updateStars(0); // Some of the new ones are too far behind, and start again
  const converted = [vi.spyOn(sector, 'toLocal'), vi.spyOn(sector, 'toWorld')];
  starfield.updateStars(0);
  expect(converted.reduce((sum, { mock }) => sum + mock.calls.length, 0)).toBeLessThan(5);
  vi.restoreAllMocks();
});

it('the background is drawn before everything transparent in front of it', () => {
  const scene = createTestScene();
  new StarfieldManager(scene, new SectorObjectsNode(scene));
  const { alphaIndex } = scene.getMeshByName('BGStars')!;
  expect(alphaIndex).toBeLessThan(new Mesh('beam', scene).alphaIndex);
});
