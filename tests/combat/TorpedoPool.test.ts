import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { TorpedoPool } from '@/combat/TorpedoPool';
import type { Torpedo } from '@/entities/Torpedo';

let engine: NullEngine;
let pool: TorpedoPool;

beforeEach(() => {
  engine = new NullEngine();
  pool = new TorpedoPool(new Scene(engine));
});
afterEach(() => {
  pool.dispose();
  engine.dispose();
});

/** Enemies fire from 40 units at these steps. For each shot, how quiet it was in each step until it hit */
function fight(shots: number[]): number[][] {
  const seen = new Map<Torpedo, number[]>();
  for (let step = 0; step < shots[shots.length - 1] + 70; step++) {
    if (shots.includes(step)) seen.set(pool.fireHumon(new Vector3(6, 2, -40))!, []);
    pool.update();
    for (const [torpedo, quiet] of seen) {
      if (!pool.activeTorpedoes.includes(torpedo)) continue;
      quiet.push(torpedo.quiet);
      if (torpedo.position.length() < 5) pool.remove(torpedo);
    }
  }
  return [...seen.values()];
}
const atTheHit = (quiet: number[]) => quiet[quiet.length - 1];

describe('Flames when many enemies fire. More than three red flashes in a second can cause seizures', () => {
  it('are as large as ever for one torpedo, and for those that hit more than a second apart', () => {
    expect(fight([0]).flat().every((quiet) => quiet === 0)).toBe(true);
    expect(fight([0, 75, 150]).flat().every((quiet) => quiet === 0)).toBe(true);
  });

  it.each([1, 5, 10, 15])('shrink from hit to hit when they come %i steps apart, and are smallest from the fourth on', (apart) => {
    const [first, second, third, ...others] = fight([0, 1, 2, 3, 4].map((i) => i * apart)).map(atTheHit);
    expect(first).toBe(0);
    expect(second).toBeGreaterThan(0.3);
    expect(third).toBeGreaterThan(second + 0.3);
    for (const quiet of others) expect(quiet).toBeCloseTo(1);
  });

  it('remember those that have hit already, but do not wait for those that a warp took away', () => {
    const inAWhile = (steps: number) => {
      for (let step = 0; step < steps; step++) pool.update();
    };
    for (let i = 0; i < 3; i++) pool.fireHumon(new Vector3(6, 2, -5.6));
    inAWhile(1);
    for (const torpedo of [...pool.activeTorpedoes]) pool.remove(torpedo);
    expect(pool.fireHumon(new Vector3(6, 2, -20))!.quiet).toBeCloseTo(1);
    pool.clearAll();
    inAWhile(140);
    for (let i = 0; i < 3; i++) pool.fireHumon(new Vector3(6, 2, -80));
    pool.clearAll();
    inAWhile(30);
    expect(pool.fireHumon(new Vector3(6, 2, -65))!.quiet).toBe(0);
  });

  it('never change at once, also for a torpedo that others overtake', () => {
    const far = pool.fireHumon(new Vector3(6, 2, -60))!;
    let before = far.quiet;
    for (let step = 0; step < 90; step++) {
      if (step >= 20 && step < 24) pool.fireHumon(new Vector3(6, 2, -40));
      pool.update();
      expect(Math.abs(far.quiet - before)).toBeLessThan(0.06);
      before = far.quiet;
    }
    expect(before).toBeGreaterThan(0.9);
  });

  it('do not care for torpedoes of the player', () => {
    for (let i = 0; i < 5; i++) pool.fireZylon(new Vector3(4, -2, 0), new Vector3(0, 0, -95 / 60));
    expect(fight([0]).flat().every((quiet) => quiet === 0)).toBe(true);
  });
});
