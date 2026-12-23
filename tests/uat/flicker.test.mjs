import { describe, expect, it } from 'vitest';
import { CELLS, change, flickerOf, isCalm } from '../../uat/lib/flicker.mjs';

const ORANGE_RED = [255, 60, 5];
const [ORANGE, CYAN, BLACK] = [[255, 140, 20], [60, 200, 255], [0, 0, 0]];
/** A picture with a disc of this colour, 1.5 times as large as the ball */
const disc = colour => Buffer.from(Array.from({ length: CELLS ** 2 }, (_, i) =>
  (Math.hypot(i % CELLS - CELLS / 2, Math.floor(i / CELLS) - CELLS / 2) < 12 ? colour : BLACK)).flat());
const HEIGHT = 540;
const [SMALL, LARGE] = [5, 80];
/** `perSecond` times on and off, for as long as the shortest film of the journey */
const strobe = (perSecond, phase, radius, on, off = BLACK) => {
  const [bright, dark] = [disc(on), disc(off)];
  return Array.from({ length: 65 }, (_, i) => ((i * perSecond / 60 + phase) % 1 < 0.5 ? bright : dark)).map(picture => ({ picture, radius }));
};
const phases = Array.from({ length: 24 }, (_, i) => i / 24);

describe('The check for flicker', () => {
  const colours = { ORANGE_RED, ORANGE, CYAN };
  it.each([3.5, 5, 10].flatMap(perSecond => Object.keys(colours).map(name => [perSecond, name])))(
    'finds a strobe of %s per second in %s in every phase, however small it is', (perSecond, name) => {
      for (const phase of phases) expect(isCalm(flickerOf(strobe(perSecond, phase, SMALL, colours[name]), HEIGHT))).toBe(false);
    });

  it('finds saturated red that changes too little in brightness to count otherwise', () => {
    for (const phase of phases) {
      const { whole, area } = flickerOf(strobe(5, phase, LARGE, [150, 0, 0], [60, 0, 0]), HEIGHT);
      expect(whole.general).toBe(0);
      expect(area.general).toBe(0);
      expect(whole.red).toBeGreaterThan(6);
      expect(area.red).toBeGreaterThan(1);
    }
  });

  it('lets three flashes per second pass, and light that stays', () => {
    for (const phase of phases) expect(isCalm(flickerOf(strobe(3, phase, LARGE, ORANGE_RED), HEIGHT))).toBe(true);
    expect(flickerOf(strobe(0, 0, LARGE, ORANGE_RED), HEIGHT)).toEqual({ whole: { general: 0, red: 0 }, area: { general: 0, red: 0 } });
  });

  it('sees whether two pictures differ', () => {
    expect(change(disc(CYAN), disc(CYAN))).toBe(0);
    expect(change(disc(CYAN), disc(BLACK))).toBeGreaterThan(0.5);
  });
});
