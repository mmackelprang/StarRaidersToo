import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Scene } from '@babylonjs/core/scene';
import { TorpType } from '@/core/types';
import { Torpedo } from '@/entities/Torpedo';
import { noisePixels, NOISE_SIZE } from '@/models/noise';
import { prepareTorpedoes, TorpedoModel } from '@/models/TorpedoModel';
import { RADIUS } from '@/models/torpedoShader';
import { prepareParticles } from '@/particles/GameParticles';
import { media, stubBrowser } from '../helpers/dom';
import { createTestScene, particlesAreDrawn } from '../helpers/scene';

/** What the shader is told */
interface Moment { flight: Vector3; drift: number[]; phases: number[]; arcs: number[]; bends: number[] }

let scene: Scene;
const child = (of: TransformNode, name: string) => of.getChildMeshes().find((mesh) => mesh.name === name) as Mesh;
const momentOf = (of: TransformNode) => (child(of, 'torpedoGlow') as unknown as { moment: Moment }).moment;
/** Plain numbers, which stay as they are when the torpedo goes on */
const look = (of: TransformNode) => {
  const { flight, drift, phases, arcs, bends } = momentOf(of);
  return [...flight.asArray(), ...drift, ...phases, ...arcs, ...bends];
};
const AHEAD = new Vector3(0, 0, -1);
function modelAt(steps: number, start?: number, isHumon = false): TransformNode {
  const node = new TransformNode('torpedo', scene);
  new TorpedoModel(node, isHumon, { start }).show(steps, AHEAD);
  return node;
}
const fire = (type = TorpType.Zylon, from = new Vector3(4, -2, 0)) => new Torpedo(scene, type, from, new Vector3(0, 0, -95 / 60));

beforeEach(() => {
  scene = createTestScene();
  new FreeCamera('camera', Vector3.Zero(), scene);
});
afterEach(() => {
  scene.getEngine().dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('The look of a torpedo', () => {
  it('depends only on its start and on the steps it has flown', () => {
    expect(look(modelAt(17, 3))).toEqual(look(modelAt(17, 3)));
    expect(look(modelAt(18, 3))).not.toEqual(look(modelAt(17, 3)));
    expect(look(modelAt(17, 4))).not.toEqual(look(modelAt(17, 3)));
  });

  it('is another one for each shot', () => {
    expect(new Set(Array.from({ length: 30 }, () => JSON.stringify(look(modelAt(5))))).size).toBe(30);
  });

  it('takes no more random numbers from the game than a plain sphere, or everything after a shot would change', () => {
    const random = vi.spyOn(Math, 'random');
    MeshBuilder.CreateSphere('plain', {}, scene); // Babylon.js makes a name for its geometry
    const { length } = random.mock.calls;
    random.mockClear();
    prepareTorpedoes(scene);
    prepareParticles(scene);
    expect(random).not.toHaveBeenCalled();
    modelAt(50);
    expect(random).toHaveBeenCalledTimes(length);
  });

  it('goes on with each step of the game, and not with drawing', () => {
    const torpedo = fire();
    torpedo.update();
    const before = look(torpedo);
    for (let i = 0; i < 5; i++) scene.render();
    expect(look(torpedo)).toEqual(before);
    torpedo.update();
    expect(look(torpedo)).not.toEqual(before);
  });

  it('is told only small numbers, however long it flies, and nothing appears or goes at once', () => {
    const node = new TransformNode('torpedo', scene);
    const model = new TorpedoModel(node, false, { start: 2 });
    let before: number[] | undefined;
    for (let step = 0; step < 2000; step++) {
      model.show(step, AHEAD);
      const { drift, phases, arcs, bends } = momentOf(node);
      for (const value of [...drift, ...phases, ...bends]) expect(value >= 0 && value < 1).toBe(true);
      const strengths = arcs.filter((_, i) => i % 4 === 3);
      expect(Math.min(...strengths)).toBeGreaterThanOrEqual(0);
      if (before) expect(Math.max(...strengths.map((s, i) => Math.abs(s - before![i])))).toBeLessThan(0.35);
      before = strengths;
    }
  });

  it('points where the torpedo flies, also when that changes', () => {
    const enemy = fire(TorpType.Humon, new Vector3(13, 0, -40));
    expect(momentOf(enemy).flight.x).toBeCloseTo(-1 / Math.hypot(1, 0.6));
    const at = enemy.position.clone();
    for (let i = 0; i < 30; i++) {
      at.copyFrom(enemy.position);
      enemy.update();
      const moved = enemy.position.subtract(at).normalize();
      expect(Vector3.Distance(momentOf(enemy).flight, moved)).toBeLessThan(1e-6);
    }
    expect(momentOf(enemy).flight.z).toBeGreaterThan(0.95);

    const own = fire();
    expect(momentOf(own).flight.asArray()).toEqual([0, 0, -1]);
    own.velocity.set(1, 0, 0);
    own.update();
    expect(momentOf(own).flight.asArray()).toEqual([1, 0, 0]);
  });

  it('changes more slowly for players who prefer less motion', () => {
    stubBrowser();
    const usual = look(modelAt(10, 1));
    media.set('(prefers-reduced-motion: reduce)');
    expect(look(modelAt(10, 1))).not.toEqual(usual);
    expect(look(modelAt(30, 1))).toEqual(usual);
  });
});

describe('The body of a torpedo', () => {
  const visible = (of: TransformNode) => of.getChildMeshes().filter((mesh) => mesh.isVisible).map((mesh) => mesh.name);

  it('is a plain ball until the shader is there, and for good if it never comes', () => {
    const isReady = vi.spyOn(ShaderMaterial.prototype, 'isReady').mockReturnValue(false);
    const torpedo = fire();
    for (let i = 0; i < 10; i++) torpedo.update();
    expect(visible(torpedo)).toEqual(['torpedoBall']);
    expect(child(torpedo, 'torpedoBall').getBoundingInfo().boundingBox.extendSize.x).toBeCloseTo(RADIUS);
    isReady.mockReturnValue(true);
    torpedo.update();
    expect(visible(torpedo)).toEqual(['torpedoGlow']);
    isReady.mockClear();
    torpedo.update();
    expect(visible(fire())).toEqual(['torpedoGlow']);
    expect(isReady).not.toHaveBeenCalled(); // It is there for all of them
  });

  it('goes with it, 100 times, and what they share stays for the next', () => {
    const count = () => [scene.meshes, scene.transformNodes, scene.materials, scene.textures, scene.geometries, scene.particleSystems]
      .map((all) => all.length).concat(scene.onAfterRenderObservable.observers.length, scene.onBeforeRenderObservable.observers.length);
    prepareTorpedoes(scene);
    for (const type of [TorpType.Zylon, TorpType.Humon]) fire(type).dispose();
    const before = count();
    const materials = new Set<unknown>();
    for (let i = 0; i < 100; i++) {
      const torpedo = fire(i % 2 ? TorpType.Zylon : TorpType.Humon);
      for (let step = 0; step < 3; step++) torpedo.update();
      torpedo.getChildMeshes().forEach((mesh) => materials.add(mesh.material));
      torpedo.dispose();
      modelAt(1, i).dispose(false, true); // As the object viewer does it
    }
    expect(count()).toEqual(before);
    expect(materials.size).toBe(4); // A glow and a ball for each side
    for (const material of materials) expect(scene.materials).toContain(material);
  });
});

describe('Getting ready while the game loads', () => {
  it('ends by itself when the shaders are there, and leaves nothing to draw', async () => {
    prepareTorpedoes(scene);
    prepareParticles(scene);
    expect(scene.particleSystems).toEqual([]);
    const { length } = scene.onAfterRenderObservable.observers;
    expect(length).toBe(2);
    for (const texture of scene.textures) texture.getInternalTexture()!.isReady = true; // NullEngine never says so
    for (let i = 0; i < 100 && scene.onAfterRenderObservable.observers.length > 0; i++) {
      scene.render();
      await new Promise((resolve) => { setTimeout(resolve, 1); });
    }
    expect(scene.onAfterRenderObservable.observers).toHaveLength(0);
    expect(scene.meshes).toHaveLength(0);
    const torpedo = fire();
    expect(child(torpedo, 'torpedoGlow').isVisible).toBe(true); // From the first moment on
    torpedo.update();
    await particlesAreDrawn(scene);
  });
});

describe('The noise', () => {
  it('uses its range, is grey on average, and has no seams', () => {
    const pixels = noisePixels();
    for (let channel = 0; channel < 4; channel++) {
      const at = (x: number, y: number) => pixels[4 * ((y % NOISE_SIZE) * NOISE_SIZE + (x % NOISE_SIZE)) + channel];
      const all = Array.from({ length: NOISE_SIZE ** 2 }, (_, i) => at(i % NOISE_SIZE, Math.floor(i / NOISE_SIZE)));
      expect(all.reduce((sum, value) => sum + value, 0) / all.length).toBeCloseTo(127.5, 0);
      expect(Math.min(255 - Math.max(...all), Math.min(...all))).toBe(0);
      expect(Math.max(...all) - Math.min(...all)).toBeGreaterThan(200);
      const step = (x: number) => Math.max(...Array.from({ length: NOISE_SIZE }, (_, y) => Math.abs(at(x, y) - at(x + 1, y))));
      const usual = Math.max(...Array.from({ length: NOISE_SIZE - 1 }, (_, x) => step(x)));
      expect(step(NOISE_SIZE - 1)).toBeLessThanOrEqual(usual);
    }
  });
});
