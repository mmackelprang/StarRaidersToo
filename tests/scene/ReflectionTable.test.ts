import { describe, expect, it } from 'vitest';
import { reflection } from '@/scene/ReflectionTable';

describe('The table of reflections', () => {
  // From the picture of Babylon.js, decoded: Misc/brdfTextureTools.js
  it.each([
    [[0.25, 0.25], [0.198, 0.957]],
    [[0.5, 0.25], [0.032, 0.983]],
    [[0.98, 0.25], [0, 0.991]],
    [[0.25, 0.5], [0.078, 0.836]],
    [[0.5, 0.5], [0.022, 0.851]],
    [[0.98, 0.5], [0, 0.908]],
    [[0.25, 0.75], [0.027, 0.737]],
    [[0.98, 0.75], [0, 0.619]],
  ])('has the values of Babylon.js at angle and roughness %j', ([cosine, roughness], expected) => {
    reflection(cosine, roughness).forEach((value, i) => expect(Math.abs(value - expected[i])).toBeLessThan(0.02));
  });

  it('reflects no more than all light, anywhere', () => {
    for (let cosine = 0.02; cosine < 1; cosine += 0.07) {
      for (let roughness = 0.02; roughness < 1; roughness += 0.07) {
        const [atEdge, full] = reflection(cosine, roughness);
        expect(atEdge).toBeGreaterThanOrEqual(0);
        expect(atEdge).toBeLessThanOrEqual(full);
        expect(full).toBeLessThan(1.02);
      }
    }
  });
});
