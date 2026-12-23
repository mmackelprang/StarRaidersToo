import { expect, it } from 'vitest';
import { SectorGridType } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { TroopMovementManager } from '@/galaxy/TroopMovementManager';

/** iOS: GalaxyMapModel.swift, updateHumonTroopMovements() */
it.each([[1, 4800], [2, 2400], [3, 1600], [4, 1200], [5, 960]])('at difficulty %i an update comes every %i steps', (difficulty, steps) => {
  const galaxy = new GalaxyMapModel(difficulty);
  const troops = new TroopMovementManager(difficulty);
  const updates: number[] = [];
  for (let step = 1; step <= 2 * steps; step++) if (troops.update(galaxy)) updates.push(step);
  expect(updates).toEqual([steps, 2 * steps]);
});

it('a starbase is under siege when there are enemies on all four sides', () => {
  const galaxy = new GalaxyMapModel(5);
  for (const sector of galaxy.map) sector.sectorType = SectorGridType.Empty;
  galaxy.map[40].sectorType = SectorGridType.Starbase;
  const troops = new TroopMovementManager(5);
  const update = () => { while (!troops.update(galaxy)); };
  for (const side of [24, 56, 39]) galaxy.map[side].sectorType = SectorGridType.Enemy;
  update();
  expect(troops.siegedStations).toEqual([]);
  galaxy.map[41].sectorType = SectorGridType.Enemy3;
  update();
  expect(troops.siegedStations).toEqual([40]);
});
