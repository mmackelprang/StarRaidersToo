import type { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { WarpEffect } from '@/scene/WarpEffect';
import { createTestScene } from '../helpers/scene';

afterEach(() => { vi.unstubAllGlobals(); });

const wantsLessMotion = (matches: boolean) => vi.stubGlobal('window', { matchMedia: () => ({ matches }) });

it('the tunnel passes twice in 6 seconds of the game, and is gone after stop()', () => {
  wantsLessMotion(false);
  const scene = createTestScene();
  const effect = new WarpEffect(scene);
  const tunnel = scene.getMeshByName('warpTunnel')!;
  effect.update(1);
  expect(tunnel.isVisible).toBe(false);

  effect.start();
  expect(tunnel.isVisible).toBe(true);
  const seen = [tunnel.position.z];
  for (let i = 0; i < 4; i++) {
    effect.update(1.5);
    seen.push(tunnel.position.z);
  }
  expect(seen).toEqual([-300, 0, -300, 0, -300]);
  effect.stop();
  expect(tunnel.isVisible).toBe(false);
});

describe('The streaks of a warp', () => {
  const layersOf = (scene: Scene) => scene.meshes.filter(({ name }) => name.startsWith('warpStreaks'));

  it('are seen only during the warp, and nothing is left after dispose()', () => {
    wantsLessMotion(false);
    const scene = createTestScene();
    const effect = new WarpEffect(scene);
    const seen = () => layersOf(scene).map(({ isVisible }) => isVisible);
    expect(seen()).toEqual([false, false, false]);
    effect.start();
    expect(seen()).toEqual([true, true, true]);
    effect.stop();
    expect(seen()).toEqual([false, false, false]);
    effect.dispose();
    expect(scene.meshes).toEqual([]);
    expect(scene.materials.filter(({ name }) => name.startsWith('warp'))).toEqual([]);
  });

  it('come towards the player, faster than the tunnel, each layer at a speed of its own', () => {
    wantsLessMotion(false);
    const scene = createTestScene();
    const effect = new WarpEffect(scene);
    effect.start();
    effect.update(0.1);
    const speeds = layersOf(scene).map(({ position }) => position.z / 0.1);
    expect(new Set(speeds).size).toBe(3);
    for (const speed of speeds) expect(speed).toBeGreaterThan(200);
  });

  it('never come near the middle of the view, where they would fill it', () => {
    wantsLessMotion(false);
    const scene = createTestScene();
    new WarpEffect(scene);
    for (const layer of layersOf(scene)) {
      const places = layer.getVerticesData('position')!;
      for (let i = 0; i < places.length; i += 3) expect(Math.hypot(places[i], places[i + 1])).toBeGreaterThan(4);
    }
  });

  it('are left out for players who want less motion', () => {
    wantsLessMotion(true);
    const scene = createTestScene();
    new WarpEffect(scene).start();
    expect(layersOf(scene).some(({ isVisible }) => isVisible)).toBe(false);
  });
});
