import { describe, it, expect } from 'vitest';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { RepairBeam } from '@/scene/RepairBeam';
import { createCombat, createTestScene } from '../helpers/scene';

const RADIUS = 0.3;

/** A station ahead, and the beam. `ends()` tells where the player sees the two ends of what is drawn */
function setUp() {
  const scene = createTestScene();
  const { combat, sector } = createCombat(scene);
  combat.spawnStation();
  const station = combat.activeStation!;
  const beam = new RepairBeam(scene, station);
  const mesh = scene.getMeshByName('repairBeam') as Mesh;
  const ends = () => {
    sector.node.computeWorldMatrix(true);
    const matrix = mesh.computeWorldMatrix(true);
    const { minimum, maximum } = mesh.getBoundingInfo().boundingBox;
    return [minimum.y, maximum.y].map((y) => Vector3.TransformCoordinates(new Vector3(0, y, 0), matrix));
  };
  return { scene, sector, station, beam, mesh, ends };
}

describe('RepairBeam', () => {
  // Pushes on the stick: up and down, left and right
  it.each([[0, 0], [0, 0.3], [0.3, 0], [-0.3, 0], [0.6, 0], [1.2, 0], [Math.PI / 2, 0], [-Math.PI / 2, 0], [0, Math.PI / 2], [0, Math.PI], [0.7, -2]])(
    'goes from the station to the ship after a turn by %d and %d, and past the window', (pitch, yaw) => {
      const { sector, station, beam, ends } = setUp();
      sector.applyJoystickInput(pitch, yaw);
      beam.update(1 / 60);
      const from = sector.toWorld(station.position);
      const [near, far] = ends().sort((a, b) => a.length() - b.length());
      expect(Vector3.Distance(far, from)).toBeLessThan(0.001);
      expect(near.length()).toBeLessThan(4); // Within the ship

      // The end is under or over the window, never in the picture. The view is 46 degrees high
      expect(Math.abs(near.y)).toBeGreaterThan(Math.abs(near.z));
      // And from where the player looks, it is a line and no wall
      const along = far.subtract(near);
      const t = Math.max(0, Math.min(1, -Vector3.Dot(near, along) / along.lengthSquared()));
      expect(near.add(along.scale(t)).length()).toBeGreaterThan(5 * RADIUS);
    });

  it('changes between red and blue in 1.75 seconds', () => {
    const { beam, mesh } = setUp();
    const colour = () => {
      const { r, b } = (mesh.material as unknown as { emissiveColor: { r: number; b: number } }).emissiveColor;
      return [r, b].map((part) => Number(part.toFixed(2)));
    };
    const first = colour();
    beam.update(1.75);
    expect(colour()).toEqual([...first].reverse());
    beam.update(1.75);
    expect(colour()).toEqual(first);
  });

  it('leaves nothing behind', () => {
    const scene = createTestScene();
    const { combat } = createCombat(scene);
    combat.spawnStation();
    const before = [scene.meshes.length, scene.materials.length];
    const beam = new RepairBeam(scene, combat.activeStation!);
    expect(scene.getNodeByName('repairBeam')).not.toBeNull();
    beam.dispose();
    expect([scene.meshes.length, scene.materials.length]).toEqual(before);
  });
});
