import { afterEach, beforeEach, expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { createModel } from '@/models/createModel';
import { createTestScene } from '../helpers/scene';

let scene: Scene;
beforeEach(() => { scene = createTestScene(); });
afterEach(() => { scene.getEngine().dispose(); });

it.each([['scout', 'scout_nose'], ['fighter', 'scout_nose'], ['destroyer', 'dest_spike']] as const)(
  'the simple %s has the tip of its nose in front, at negative z', (kind, name) => {
    const ship = new TransformNode('ship', scene);
    createModel(kind, ship);
    const nose = ship.getChildMeshes().find((mesh) => mesh.name === name)!;
    const points = nose.getVerticesData('position')!;
    const world = nose.computeWorldMatrix(true);
    const corners = Array.from({ length: points.length / 3 }, (_, i) => Vector3.TransformCoordinates(Vector3.FromArray(points, 3 * i), world));
    const front = Math.min(...corners.map(({ z }) => z));
    for (const { x, y, z } of corners) if (z < front + 0.01) expect(Math.hypot(x, y)).toBeLessThan(0.01);
    const all = ship.getHierarchyBoundingVectors();
    expect(all.min.z).toBeCloseTo(front);
  });
