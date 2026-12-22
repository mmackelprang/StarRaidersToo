import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import type { Geometry } from '@babylonjs/core/Meshes/geometry';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { ObjectType } from '@/core/types';
import { SectorObject } from '@/entities/SectorObject';
import { MODEL_KINDS, type ModelKind, ModelLibrary } from '@/models/ModelLibrary';
import { modelServer } from '../helpers/models';
import { createTestScene } from '../helpers/scene';

let scene: Scene;
const serve = (options?: Parameters<typeof modelServer>[0]) => {
  const server = modelServer(options);
  vi.stubGlobal('fetch', server.fetch);
  return server;
};
const node = () => new TransformNode('ship', scene);
const meshesOf = (parent: TransformNode) => parent.getChildMeshes() as Mesh[];
const count = () => [scene.meshes, scene.materials, scene.textures, scene.geometries, scene.transformNodes].map((all) => all.length);

let warn: ReturnType<typeof vi.spyOn>;
/** Everything written to the console, as one text */
const warnings = () => warn.mock.calls.flat().map(String).join('\n');

beforeEach(() => {
  scene = createTestScene();
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  warn.mockRestore();
  scene.getEngine().dispose();
  vi.unstubAllGlobals();
});

describe('The library of models', () => {
  it('has nothing before it is loaded, and then leaves the ship as it was', () => {
    const ship = node();
    for (const kind of MODEL_KINDS) expect(ModelLibrary.attach(kind, ship)).toBe(false);
    expect(meshesOf(ship).length).toBe(0);
  });

  it('loads each file once, and says how far it is', async () => {
    const { asked } = serve();
    const progress: number[][] = [];
    expect(await ModelLibrary.load(scene, (...all) => progress.push(all))).toEqual([]);
    expect(progress).toEqual([[0, 4], [1, 4], [2, 4], [3, 4], [4, 4]]);
    for (const kind of [...MODEL_KINDS, ...MODEL_KINDS]) expect(ModelLibrary.attach(kind, node())).toBe(true);
    expect(asked.sort()).toEqual([...MODEL_KINDS].sort());
    expect(ModelLibrary.loaded(scene).sort()).toEqual([...MODEL_KINDS].sort());
  });

  it('shows none of them by itself', async () => {
    serve();
    await ModelLibrary.load(scene);
    expect(scene.meshes.length).toBeGreaterThan(0);
    expect(scene.meshes.filter((mesh) => mesh.isEnabled()).map((mesh) => mesh.name)).toEqual([]);
  });

  it.each([
    ['is missing', '404', new Response('', { status: 404 })],
    ['is a page that says so, as from the dev server', 'Error', new Response('<!DOCTYPE html><html></html>')],
    ['is cut off', 'Error', new Response(new Uint8Array([0x67, 0x6c, 0x54, 0x46, 2, 0, 0, 0, 99, 0, 0, 0, 9, 0, 0, 0]))],
  ])('names a file that %s, says why, and has the others', async (_, why, answer) => {
    const { fetch } = modelServer();
    vi.stubGlobal('fetch', (url: string) => (url.endsWith('fighter.glb') ? Promise.resolve(answer) : fetch(url)));
    expect(await ModelLibrary.load(scene)).toEqual(['fighter']);
    expect(warn).toHaveBeenCalledOnce();
    expect(warnings()).toMatch(new RegExp(`The model fighter could not be loaded:[^]*${why}`));
    expect(MODEL_KINDS.map((kind) => ModelLibrary.attach(kind, node()))).toEqual(MODEL_KINDS.map((kind) => kind !== 'fighter'));
  });

  it('never fails, not even without a connection', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await ModelLibrary.load(scene)).toEqual([...MODEL_KINDS]);
    expect(warnings()).toContain('Failed to fetch');
  });

  it('gives up quietly when the game closes meanwhile', async () => {
    const { fetch } = modelServer();
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', (url: string, options: RequestInit) => {
      signal = options.signal!;
      return fetch(url);
    });
    const loading = ModelLibrary.load(scene);
    scene.getEngine().dispose();
    expect(signal!.aborted).toBe(true);
    expect(await loading).toEqual([...MODEL_KINDS]);
    expect(warn).not.toHaveBeenCalled();
  });

  // What Chrome does then is a matter for the UAT journey 'closing'. NullEngine compiles and decodes nothing
  it('makes nothing more in a scene that ends while it reads, whenever that is', async () => {
    serve();
    const newScene = () => { scene = createTestScene(); return scene; };
    scene.getEngine().dispose();
    await ModelLibrary.load(newScene()); // The files and modules are there from now on, so that few turns are enough
    for (let turns = 0; turns < 40; turns += 8) {
      scene.getEngine().dispose();
      const loading = ModelLibrary.load(newScene());
      const old = scene;
      for (let i = 0; i < turns; i++) await new Promise((resolve) => { setTimeout(resolve); });
      const isComplete = ModelLibrary.loaded(old).length === MODEL_KINDS.length;
      old.getEngine().dispose();
      const next = newScene();
      expect(await loading).toHaveLength(isComplete ? 0 : MODEL_KINDS.length - ModelLibrary.loaded(old).length);
      for (let i = 0; i < 5; i++) await new Promise((resolve) => { setTimeout(resolve); });
      for (const each of [old, next]) expect([each.meshes, each.materials, each.textures, each.geometries].map((all) => all.length)).toEqual([0, 0, 0, 0]);
    }
    expect(warn).not.toHaveBeenCalled();
  });

  // Those of the files, after the sizes of iOS: the Scout and the Destroyer as they are, the station halved.
  // iOS has no Fighter: it is as wide as the box that torpedoes hit there
  it.each([
    ['scout', [5.71, 5.66, 4.41]],
    ['fighter', [10, 5.22, 10.56]],
    ['destroyer', [6.6, 13.38, 6.47]],
    ['station', [49.95, 28.27, 44.66]],
  ] as const)('shows the %s in its size, around the middle of its parent', async (kind, size) => {
    serve();
    await ModelLibrary.load(scene);
    const ship = node();
    ship.position.set(100, 200, 300);
    ModelLibrary.attach(kind, ship);
    const { min, max } = ship.getHierarchyBoundingVectors();
    max.subtract(min).asArray().forEach((length, i) => expect(length).toBeCloseTo(size[i], 1));
    const middle = min.add(max).scale(0.5).subtract(ship.position);
    // The station has three arms, and turns around its hub
    expect(Math.abs(middle.x)).toBeLessThan(0.2);
    expect(Math.abs(middle.y)).toBeLessThan(0.2);
    expect(Math.abs(middle.z)).toBeLessThan(kind === 'station' ? 7 : 0.2);
  });

  it('has the nose of its ships in front, at negative z, and their top above', async () => {
    serve();
    await ModelLibrary.load(scene);
    /** The corners of the hull within this distance of the middle, from left to right */
    const hull = (kind: ModelKind, width: number) => {
      const ship = node();
      ship.position.setAll(0);
      ModelLibrary.attach(kind, ship);
      return meshesOf(ship).flatMap((mesh) => {
        const [points, world] = [mesh.getVerticesData('position')!, mesh.computeWorldMatrix(true)];
        return Array.from({ length: points.length / 3 }, (_, i) => Vector3.TransformCoordinates(Vector3.FromArray(points, 3 * i), world));
      }).filter(({ x }) => Math.abs(x) < width);
    };
    const reach = (points: Vector3[], axis: 'y' | 'z') => [Math.min, Math.max].map((end) => end(...points.map((p) => p[axis])));
    // The scout is a ball with its engine behind it. The hatch is on its top, and the guns are under its chin
    const [front, back] = reach(hull('scout', 0.9), 'z');
    expect(back).toBeGreaterThan(-front + 0.1);
    const lowest = hull('scout', 0.9).filter(({ z }) => z < front + 0.25);
    expect(Math.hypot(...lowest.map(({ y }) => y)) / Math.sqrt(lowest.length)).toBeLessThan(0.8);
    // The fighter has two long prongs in front of its cabin, whose engine is level with theirs
    const [cabin, rear] = reach(hull('fighter', 0.6), 'z');
    const [prongs, engines] = reach(hull('fighter', 2.5), 'z');
    expect(cabin).toBeGreaterThan(prongs + 1.5);
    expect(Math.abs(rear - engines)).toBeLessThan(0.7);
  });

  it('faces its triangles outwards, and hides their backs', async () => {
    serve();
    await ModelLibrary.load(scene);
    for (const kind of MODEL_KINDS) {
      const ship = node();
      ModelLibrary.attach(kind, ship);
      for (const mesh of meshesOf(ship)) {
        expect(mesh.material!.backFaceCulling).toBe(true);
        expect(mesh.material!.needAlphaBlending()).toBe(false);
        const [indices, points, normals] = [mesh.getIndices()!, mesh.getVerticesData('position')!, mesh.getVerticesData('normal')!];
        let agree = 0;
        for (let t = 0; t < indices.length; t += 3) {
          const [a, b, c] = [0, 1, 2].map((i) => indices[t + i] * 3);
          const u = [0, 1, 2].map((i) => points[b + i] - points[a + i]);
          const v = [0, 1, 2].map((i) => points[c + i] - points[a + i]);
          const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
          if (face[0] * normals[a] + face[1] * normals[a + 1] + face[2] * normals[a + 2] >= 0) agree += 1;
        }
        expect(agree / (indices.length / 3)).toBeGreaterThan(0.99);
      }
    }
  });

  it('shares geometry, materials and textures, whatever its ships do when they go', async () => {
    serve();
    await ModelLibrary.load(scene);
    const before = count();
    const looks = (ship: TransformNode) => meshesOf(ship).map((mesh) => {
      const material = mesh.material as PBRMaterial;
      return [mesh.geometry, material, material.albedoTexture, material.bumpTexture];
    });
    // Not toEqual(): it would compare, and print, all that hangs on these objects
    const isSame = (a: unknown[][], b: unknown[][]) => a.flat().every((part, i) => part === b.flat()[i]);
    for (const kind of MODEL_KINDS) {
      const [first, second] = [0, 1].map(() => new SectorObject('ship', scene, ObjectType.HumonShip));
      ModelLibrary.attach(kind, first);
      ModelLibrary.attach(kind, second);
      const shared = looks(first);
      expect(shared.length).toBeGreaterThan(0);
      expect(isSame(looks(second), shared)).toBe(true);
      first.dispose(); // With its materials and textures, as the simple ships do
      for (const [geometry, material, ...textures] of shared) {
        expect(scene.geometries.includes(geometry as Geometry)).toBe(true);
        expect(scene.materials.includes(material as PBRMaterial)).toBe(true);
        for (const texture of textures) expect(scene.textures.includes(texture as BaseTexture)).toBe(true);
      }
      expect(isSame(looks(second), shared)).toBe(true);
      second.dispose(false, true);
    }
    expect(count()).toEqual(before);
  });
});
