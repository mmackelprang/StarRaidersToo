import { afterEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShipType } from '@/core/types';
import { HumonShip } from '@/entities/HumonShip';
import { SectorObjectsNode } from '@/scene/SectorObjectsNode';
import { createTestScene } from '../helpers/scene';

/** iOS: HumonShip.swift. The lowest and the highest random number show the range */
const LOWEST = 0;
const HIGHEST = 1 - 1e-9;

afterEach(() => { vi.restoreAllMocks(); });

function createEnemy(random: number) {
  vi.spyOn(Math, 'random').mockReturnValue(random);
  const scene = createTestScene();
  return { enemy: new HumonShip(scene, ShipType.Scout), sector: new SectorObjectsNode(scene) };
}

describe('A maneuver', () => {
  /** Where it leads from here, and how many steps it takes */
  function fly(from: Vector3, random: number) {
    const { enemy, sector } = createEnemy(random);
    enemy.position = from.clone();
    enemy.maneuver(sector); // Chooses the target
    const kind = enemy.currentManeuverType;
    let steps = 0;
    for (; enemy.currentManeuverType !== 'fullstop'; steps++) enemy.maneuver(sector);
    return { kind, steps, by: enemy.position.subtract(from).asArray().map((v) => Math.round(v * 1000) / 1000) };
  }

  it.each([
    ['on the left far away: to the right and closer', [-5, 0, -50], 'zig', [20, -30, 5], [40, 30, 10]],
    ['on the right far away: to the left and closer', [5, 0, -50], 'zag', [-40, -30, 5], [-20, 30, 10]],
    ['in the middle: to the left', [0, 0, -50], 'zag', [-40, -30, 5], [-20, 30, 10]],
    ['close: back', [5, 0, -20], 'zag', [-40, -30, -25], [-20, 30, -10]],
    ['behind the ship: back in front of it', [-5, 0, 10], 'zig', [20, -30, -25], [40, 30, -10]],
  ])('%s', (_, from, kind, least, most) => {
    expect(fly(Vector3.FromArray(from), LOWEST)).toEqual({ kind, steps: 60, by: least });
    expect(fly(Vector3.FromArray(from), HIGHEST)).toEqual({ kind, steps: 240, by: most });
  });
});

it.each([
  { random: LOWEST, first: 30, next: 185 },
  { random: HIGHEST, first: 339, next: 799 },
])('fires after $first steps, and then every $next', ({ random, first, next }) => {
  const { enemy, sector } = createEnemy(random);
  const shots: number[] = [];
  for (let step = 0; shots.length < 2; step++) if (enemy.maneuver(sector)) shots.push(step);
  expect(shots).toEqual([first, first + next + 1]);
});
