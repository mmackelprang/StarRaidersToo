import { it, expect } from 'vitest';
import { WarpEffect } from '@/scene/WarpEffect';
import { createTestScene } from '../helpers/scene';

it('the tunnel passes twice in 6 seconds of the game, and is gone after stop()', () => {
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
