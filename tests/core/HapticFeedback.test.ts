import { it, expect, afterEach, vi } from 'vitest';
import { HapticFeedback } from '@/core/HapticFeedback';

afterEach(() => { vi.unstubAllGlobals(); });

it('a kill is three pulses, a hit on the shields one short one, and death one long one', () => {
  const vibrate = vi.fn((_: number[]) => true);
  vi.stubGlobal('navigator', { vibrate });
  HapticFeedback.error();
  HapticFeedback.medium();
  HapticFeedback.oldSchool();
  const [[kill], [hit], [death]] = vibrate.mock.calls;
  expect([kill, hit, death].map((pattern) => pattern.length)).toEqual([3, 1, 1]);
  expect(death[0]).toBeGreaterThan(hit[0]);
});

it.each<[string, object]>([
  ['knows no vibration', {}],
  ['refuses it', { vibrate: () => { throw new Error('no'); } }],
])('nothing happens in a browser that %s', (_, navigator) => {
  vi.stubGlobal('navigator', navigator);
  expect(() => HapticFeedback.error()).not.toThrow();
});
