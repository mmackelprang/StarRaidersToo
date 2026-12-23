import { describe, expect, it } from 'vitest';
import { CELLS, change, flickerOf, isCalm, screenFlickerOf } from '../../uat/lib/flicker.mjs';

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

describe('The check of the whole screen', () => {
  const SCREEN = { width: 240, height: 180 };
  const [COLUMNS, ROWS] = [60, 45];
  // A field is 20 x 15 cells, and a quarter of it may flash: 75 cells
  const FIELD = 20;
  /** `colourAt` a cell in a frame; black where it tells none */
  const film = (colourAt, frames = 90) => Array.from({ length: frames }, (_, frame) => Buffer.from(
    Array.from({ length: COLUMNS * ROWS }, (_, i) => colourAt(i % COLUMNS, Math.floor(i / COLUMNS), frame) || BLACK).flat()));
  const isOn = (perSecond, frame, phase = 0) => (frame * perSecond / 60 + phase) % 1 < 0.5;
  /** A rectangle in the lower right corner, or everything */
  const flashing = (perSecond, on, off = BLACK, width = COLUMNS, height = ROWS) => film((x, y, frame) =>
    (x >= COLUMNS - width && y >= ROWS - height ? (isOn(perSecond, frame) ? on : off) : BLACK));
  const flickerIn = pictures => screenFlickerOf(pictures, SCREEN);
  const NONE = { general: 0, red: 0 };

  it.each([3.5, 5, 10, 30])('finds a strobe of %s per second', (perSecond) => {
    const { together, places } = flickerIn(flashing(perSecond, ORANGE_RED));
    expect(together).toEqual({ general: 4, red: 4 });
    expect(places).toEqual({ general: 4, red: 4 });
  });

  it.each([['light', ORANGE_RED, BLACK], ['dark', BLACK, ORANGE_RED]])('finds seven changes in a second, the first one to %s', (_, one, other) => {
    const pictures = film((x, y, frame) => (Math.min(7, Math.floor(frame / 8)) % 2 ? one : other));
    expect(flickerIn(pictures).together).toEqual({ general: 4, red: 4 });
  });

  it('lets three flashes per second pass', () => {
    expect(flickerIn(flashing(3, ORANGE_RED))).toEqual({ together: NONE, places: NONE });
  });

  it.each([
    [3.5, 2, 0, 2], [7, 3, 0, 1.4], [7, 3, 1, 1.4], [15, 5, 0, 0.8], [15, 5, 1, 0.32], [30, 10, 0, 0.4],
  ])('finds %s flashes per second that jump between %s places in one field; its rows follow each other by %s frames', (perSecond, places, delay, share) => {
    const wide = FIELD / places;
    const flicker = flickerIn(film((x, y, frame) => {
      const [column, row, now] = [x - (COLUMNS - FIELD), y - (ROWS - 15), frame - y % 3 * delay];
      return column >= 0 && row >= 0 && now >= 0 && isOn(perSecond, now)
        && Math.floor(column / wide) === Math.floor(now * perSecond / 60) % places && ORANGE_RED;
    }));
    expect(flicker).toEqual({ together: { general: share, red: share }, places: NONE });
  });

  it('finds stripes that flash by turns', () => {
    const { together } = flickerIn(film((x, y, frame) => isOn(5, frame, x % (FIELD / 2) < FIELD / 4 ? 0 : 0.5) && ORANGE_RED));
    expect(together).toEqual({ general: 2, red: 2 });
  });

  it('lets places pass that flash each at a time of its own', () => {
    const { together, places } = flickerIn(film((x, y, frame) => isOn(5, frame, (x * 7 + y * 13) % 12 / 12) && ORANGE_RED));
    expect(places.general).toBe(4);
    expect(Math.max(together.general, together.red)).toBeLessThan(0.5);
  });

  it('does not count stripes that only move, also beside a cell that flashes', () => {
    const flicker = flickerIn(film((x, y, frame) => (y === 0
      ? x === 0 && isOn(5, frame) && ORANGE_RED
      : (x + Math.floor(frame / 3)) % (FIELD / 2) < FIELD / 4 && ORANGE_RED)));
    expect(flicker).toEqual({ together: { general: 0.01, red: 0.01 }, places: { general: 0.01, red: 0.01 } });
  });

  it.each([
    ['just under the limit', 10, 7, 0.93], ['just over it', 10, 8, 1.07],
    ['as wide as a field', 20, 4, 1.07], ['higher than a field', 4, 20, 0.8],
  ])('tells how large the area is: %s', (_, width, height, share) => {
    const { together, places } = flickerIn(flashing(5, ORANGE_RED, BLACK, width, height));
    expect(together).toEqual({ general: share, red: share });
    expect(places).toEqual({ general: share, red: share });
  });

  const grey = value => [value, value, value];
  it.each([
    ['too little change of brightness', grey(84), BLACK, 0, 0], ['just enough', grey(95), BLACK, 4, 0],
    ['bright on both sides', grey(255), grey(238), 0, 0],
    ['red without a change of brightness', [150, 0, 0], [60, 0, 0], 0, 4],
    ['too little change of red', [65, 0, 0], BLACK, 0, 0], ['just enough red', [78, 0, 0], BLACK, 0, 4],
    ['orange, which is no saturated red', ORANGE, BLACK, 4, 0],
  ])('counts only what the limits name: %s', (_, on, off, general, red) => {
    expect(flickerIn(flashing(5, on, off))).toEqual({ together: { general, red }, places: { general, red } });
  });

  it('finds flicker that is over before the film ends', () => {
    const { together, places } = flickerIn(film((x, y, frame) => frame < 70 && isOn(5, frame) && ORANGE_RED, 160));
    expect(together.general).toBe(4);
    expect(places.general).toBe(4);
  });
});
