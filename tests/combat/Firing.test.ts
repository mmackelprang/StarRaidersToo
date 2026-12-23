import { expect, it } from 'vitest';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { ShipType, ViewMode } from '@/core/types';
import { createCombat, createTestScene, placeAsSeen } from '../helpers/scene';

/** iOS: fireTorp() */
it.each([
  { difficulty: 1, ahead: 5, aft: 3 },
  { difficulty: 2, ahead: 4, aft: 2 },
  { difficulty: 3, ahead: 3, aft: 1 },
  { difficulty: 5, ahead: 1, aft: 1 },
])('at difficulty $difficulty $ahead torpedoes fly at once, $aft in the aft view, and each costs 5 times that', ({ difficulty, ahead, aft }) => {
  for (const [view, most] of [[ViewMode.ForeView, ahead], [ViewMode.AftView, aft]] as const) {
    const { combat, ship } = createCombat(createTestScene());
    const fired = Array.from({ length: 9 }, () => combat.fireZylonTorpedo(ship, difficulty, view));
    expect(fired).toEqual(Array.from({ length: 9 }, (_, i) => i < most));
    expect(ship.energyStore).toBe(10000 - most * 5 * difficulty);
  }
});

it('a torpedo makes room for the next after 140 steps', () => {
  const { combat, ship } = createCombat(createTestScene());
  const fire = () => combat.fireZylonTorpedo(ship, 5, ViewMode.ForeView);
  fire();
  let steps = 0;
  while (!fire()) {
    combat.update(ship, 5, 1 / 60);
    steps += 1;
  }
  expect(steps).toBe(140);
});

it('a torpedo of an enemy finds the ship from the side too', () => {
  const { combat, sector, ship, log } = createCombat(createTestScene());
  combat.spawnEnemies([ShipType.Scout]);
  const [enemy] = combat.activeEnemies;
  let loaded = true;
  enemy.maneuver = () => {
    const fires = loaded;
    loaded = false;
    return fires;
  };
  placeAsSeen(sector, enemy, new Vector3(20, 15, -80));
  let steps = 0;
  for (; log.length === 0 && steps < 140; steps++) combat.update(ship, 1, 1 / 60);
  expect(log).toEqual(['playerDestroyed']);
  expect(steps).toBe(Math.ceil((80 - 5) / 0.6) + 1); // From 80 to less than 5
});
