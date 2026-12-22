import { describe, it, expect } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import { TorpType } from '@/core/types';
import { Torpedo } from '@/entities/Torpedo';
import { createTestScene, particlesAreDrawn } from '../helpers/scene';

function setUp(type: TorpType, from = new Vector3(4, -2, 0)) {
  const scene = createTestScene();
  new FreeCamera('camera', Vector3.Zero(), scene);
  const torpedo = new Torpedo(scene, type, from, new Vector3(0, 0, -95 / 60));
  const trail = scene.particleSystems[0] as ParticleSystem;
  return { scene, torpedo, trail };
}

describe.each([
  ['the player', TorpType.Zylon, 'zylonTrail', -1],
  ['an enemy', TorpType.Humon, 'humonTrail', 1],
] as const)('The trail of a torpedo of %s', (_, type, name, ahead) => {
  it('follows it, and stays behind it in space', async () => {
    const { scene, torpedo, trail } = setUp(type, new Vector3(4, -2, -40));
    expect(trail.name).toBe(name);
    for (let i = 0; i < 10; i++) torpedo.update();
    const emitter = trail.emitter as AbstractMesh;
    expect(Vector3.Distance(emitter.getAbsolutePosition(), torpedo.position)).toBeLessThan(1e-4);

    const places = trail.particles.map(({ position }) => position);
    expect(places.length).toBeGreaterThan(20);
    const lead = (place: Vector3) => (torpedo.position.z - place.z) * ahead;
    expect(Math.max(...places.map(lead))).toBeGreaterThan(3); // It is a trail and no cloud
    expect(Math.min(...places.map(lead))).toBeGreaterThan(-0.2);

    // A jump of the torpedo does not take along what it left
    const before = places.map((place) => place.clone());
    torpedo.position.x += 100;
    await particlesAreDrawn(scene);
    scene.render();
    expect(trail.particles.map(({ position }) => position)).toEqual(before);
  });

  it('is gone with it, and leaves nothing behind', () => {
    const { scene, torpedo } = setUp(type);
    const others = scene.materials.filter(({ name }) => name === 'default material').length; // Babylon.js keeps it
    torpedo.update();
    torpedo.dispose();
    expect(scene.particleSystems).toEqual([]);
    expect([scene.meshes.length, scene.transformNodes.length, scene.materials.length]).toEqual([0, 0, others]);
  });
});

describe('The body of a torpedo', () => {
  it.each([['cyan', TorpType.Zylon, [0.2, 0.8, 1]], ['orange-red', TorpType.Humon, [1, 0.3, 0.1]]] as const)(
    'shines %s by itself, or the light of the scene would make it white', (_, type, colour) => {
      const { trail } = setUp(type);
      const material = (trail.emitter as AbstractMesh).material as StandardMaterial;
      expect(material.emissiveColor.asArray()).toEqual(colour);
      expect(material.disableLighting).toBe(true);
    });
});
