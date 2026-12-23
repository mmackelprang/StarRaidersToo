import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectorGridType, ShipType } from '@/core/types';
import { FleetRaids, type PlayerSectors } from '@/galaxy/FleetRaids';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';

afterEach(() => { vi.restoreAllMocks(); });

const { Scout } = ShipType;
const SECOND = 60;
const DIFFICULTIES = [1, 2, 3, 4, 5];
const intervalAt = (difficulty: number) => 4800 / difficulty;

/** A galaxy with only these sectors: a starbase, or the ships of a fleet */
function galaxyOf(sectors: Record<number, 'starbase' | ShipType[]>): GalaxyMapModel {
  const galaxy = new GalaxyMapModel(1);
  for (let i = 0; i < 128; i++) galaxy.clearSector(i);
  for (const [index, content] of Object.entries(sectors)) {
    Object.assign(galaxy.map[Number(index)], content === 'starbase'
      ? { sectorType: SectorGridType.Starbase, numberOfSectorObjects: 1 }
      : { sectorType: SectorGridType.Enemy, numberOfSectorObjects: content.length, enemyTypes: [...content] });
  }
  return galaxy;
}

const ships = (count: number) => Array<ShipType>(count).fill(Scout);
const isStarbase = (galaxy: GalaxyMapModel, index: number) => galaxy.map[index].sectorType === SectorGridType.Starbase;

function play(galaxy: GalaxyMapModel, difficulty = 1, random = () => 0) {
  let step = 0;
  const changes: number[] = [];
  /** What the player would hear of, with the step and the time left */
  const log: [event: string, step: number, stepsLeft: number | null][] = [];
  const raids = new FleetRaids(difficulty, galaxy, {
    onChanged: () => changes.push(step),
    onAttack: (raid) => log.push(['attack', step, raid.stepsLeft]),
    onSaved: (raid) => log.push(['saved', step, raid.stepsLeft]),
    onLost: (raid) => log.push(['lost', step, raid.stepsLeft]),
  }, random);
  const run = (steps: number, player: PlayerSectors = []) => {
    for (let i = 0; i < steps; i++) {
      step++;
      raids.update(player);
    }
  };
  const events = () => log.map(([event]) => event);
  return { raids, run, changes, log, events };
}

describe('The start of a raid', () => {
  it.each(DIFFICULTIES)('a raid begins after 4800 / difficulty steps, at difficulty %i', (difficulty) => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 5: [Scout] }), difficulty);
    run(intervalAt(difficulty) - 1);
    expect(raids.raids).toHaveLength(0);
    run(1);
    expect(raids.raids).toMatchObject([{ fleet: 5, starbase: 0, stepsLeft: null }]);
  });

  it.each([0, 6, NaN])('an unknown difficulty, as from a damaged setting, has the pace of the lowest: %d', (difficulty) => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 1: [Scout] }), difficulty);
    run(intervalAt(1) - 1);
    expect(raids.raids).toHaveLength(0);
    run(1 + intervalAt(1));
    expect(raids.attack?.stepsLeft).toBe(60 * SECOND);
  });

  it('fleets with 5 ships stay at home', () => {
    const { raids, run, changes } = play(galaxyOf({ 0: 'starbase', 3: ships(5) }));
    run(4 * intervalAt(1));
    expect(raids.raids).toHaveLength(0);
    expect(changes).toEqual([]);
  });

  it.each([0, 0.5, 0.99])('a fleet 2 to 4 moves away is preferred to a nearer and a farther one, whatever is drawn: %f', (drawn) => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 16: [Scout], 17: [Scout], 20: [Scout], 21: [Scout] }), 1, () => drawn);
    run(intervalAt(1));
    expect(raids.raids[0].fleet).toBe(20); // 16, 17 and 21 have 0, 1 and 5 moves to go
  });

  it('chance decides between several fleets 2 to 4 moves away', () => {
    const chosen = [0, 0.4, 0.99].map((drawn) => {
      const { raids, run } = play(galaxyOf({ 0: 'starbase', 3: [Scout], 20: [Scout], 48: [Scout] }), 1, () => drawn);
      run(intervalAt(1));
      return raids.raids[0].fleet;
    });
    expect(chosen).toEqual([3, 20, 48]);
  });

  it('without such a fleet the nearest of the farther ones goes, and only then a nearer one', () => {
    const first = (galaxy: GalaxyMapModel) => {
      const { raids, run } = play(galaxy);
      run(intervalAt(1));
      return raids.raids[0].fleet;
    };
    expect(first(galaxyOf({ 0: 'starbase', 1: [Scout], 10: [Scout], 15: [Scout] }))).toBe(10);
    expect(first(galaxyOf({ 0: 'starbase', 1: [Scout], 32: [Scout] }))).toBe(32);
  });

  it('a fleet goes to the nearest starbase, but not to one that has a raid already', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 9: 'starbase', 6: [Scout], 5: [Scout] }), 3, () => 0.99);
    run(intervalAt(3));
    expect(raids.raids).toMatchObject([{ fleet: 6, starbase: 9 }]);
    run(intervalAt(3));
    expect(raids.raids).toMatchObject([{ starbase: 9 }, { fleet: 5, starbase: 0 }]);
  });

  it.each([[1, 1], [2, 1], [3, 2], [4, 2], [5, 3]])('at difficulty %i there are at most %i raids at once', (difficulty, limit) => {
    // All far away, so that none arrives meanwhile
    const { raids, run } = play(galaxyOf({
      0: 'starbase', 15: 'starbase', 112: 'starbase', 127: 'starbase', 55: [Scout], 56: [Scout], 71: [Scout], 72: [Scout],
    }), difficulty);
    run(5 * intervalAt(difficulty));
    expect(raids.raids).toHaveLength(limit);
  });

  it('a fleet where the player is does not set out', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 5: [Scout] }));
    run(intervalAt(1), [5]);
    expect(raids.raids).toHaveLength(0);
    run(intervalAt(1));
    expect(raids.raids).toHaveLength(1);
  });

  it('the next raid begins one interval after the end of the last', () => {
    const galaxy = galaxyOf({ 0: 'starbase', 5: [Scout], 40: [Scout] });
    const { raids, run } = play(galaxy);
    run(intervalAt(1) + 100);
    galaxy.removeShip(5, Scout);
    run(1);
    expect(raids.raids).toHaveLength(0);
    run(intervalAt(1) - 1);
    expect(raids.raids).toHaveLength(0);
    run(1);
    expect(raids.raids).toMatchObject([{ fleet: 40 }]);
  });

  it('automatic = false begins nothing, begin() still works', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 5: [Scout] }));
    raids.automatic = false;
    run(3 * intervalAt(1));
    expect(raids.raids).toHaveLength(0);
    raids.begin(5, 0);
    expect(raids.raids).toMatchObject([{ fleet: 5, starbase: 0 }]);
    run(intervalAt(1));
    expect(raids.raids[0].fleet).toBe(4);
  });

  it('automatic = true again begins one at once, if its time has come meanwhile', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 5: [Scout] }));
    raids.automatic = false;
    run(2 * intervalAt(1));
    raids.automatic = true;
    run(1);
    expect(raids.raids).toMatchObject([{ fleet: 5, starbase: 0 }]);
  });

  it('begin() refuses what is not a fleet or a starbase, and what has a raid already', () => {
    const { raids } = play(galaxyOf({ 0: 'starbase', 9: 'starbase', 5: [Scout], 7: [Scout] }));
    expect(() => raids.begin(4, 0)).toThrow();
    expect(() => raids.begin(5, 1)).toThrow();
    raids.begin(5, 0);
    expect(() => raids.begin(5, 9)).toThrow();
    expect(() => raids.begin(7, 0)).toThrow();
    expect(raids.raids).toHaveLength(1);
  });
});

describe('The way of a fleet', () => {
  it('a fleet moves one sector per interval and attacks next to the starbase', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 5: [Scout] }));
    run(intervalAt(1));
    for (const sector of [4, 3, 2, 1]) {
      run(intervalAt(1) - 1);
      expect(raids.raids[0].fleet).toBe(sector + 1);
      expect(raids.attack).toBeNull();
      run(1);
      expect(raids.raids[0].fleet).toBe(sector);
    }
    expect(raids.attack).toBe(raids.raids[0]);
  });

  it.each([
    ['in the sector of the fleet', { 0: 'starbase', 2: [Scout] }],
    ['in the only way', { 0: 'starbase', 2: [Scout], 16: ships(5) }],
  ] as const)('a fleet neither leaves nor enters a sector of the player: %s', (where, sectors) => {
    const { raids, run } = play(galaxyOf(sectors as unknown as Record<number, 'starbase' | ShipType[]>));
    raids.begin(2, 0);
    run(10 * intervalAt(1), [99, where === 'in the only way' ? 1 : 2]);
    expect(raids.raids).toMatchObject([{ fleet: 2, stepsLeft: null }]);
    run(intervalAt(1));
    expect(raids.attack).toMatchObject({ fleet: 1 });
  });

  it('it goes around the player if it can', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 2: [Scout] }));
    raids.begin(2, 0);
    run(intervalAt(1), [1]);
    expect(raids.raids[0].fleet).toBe(18);
  });

  it('without a way it gives up after three intervals', () => {
    const { raids, run, events } = play(galaxyOf({ 0: 'starbase', 1: ships(5), 5: [Scout], 16: ships(5) }));
    raids.begin(5, 0);
    run(3 * intervalAt(1) - 1);
    expect(raids.raids).toHaveLength(1);
    run(1);
    expect(raids.raids).toHaveLength(0);
    expect(events()).toEqual([]);
  });

  it('waiting because of the player does not count, and a move starts the count anew', () => {
    const galaxy = galaxyOf({ 0: 'starbase', 1: ships(5), 4: [Scout], 16: ships(5) });
    const { raids, run } = play(galaxy);
    raids.begin(4, 0);
    run(2 * intervalAt(1));
    galaxy.moveFleet(1, 100);
    run(5 * intervalAt(1), [4]);
    run(intervalAt(1));
    expect(raids.raids).toMatchObject([{ fleet: 3 }]);
    galaxy.moveFleet(100, 1);
    run(2 * intervalAt(1));
    expect(raids.raids).toHaveLength(1);
    run(intervalAt(1));
    expect(raids.raids).toHaveLength(0);
  });

  it('it finds a way around other fleets', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 3: ships(5), 5: [Scout] }));
    raids.begin(5, 0);
    const way = Array.from({ length: 6 }, () => {
      run(intervalAt(1));
      return raids.raids[0].fleet;
    });
    expect(way).toEqual([4, 20, 19, 18, 2, 1]);
  });

  it('it never goes across the edge of the map', () => {
    const { raids, run } = play(galaxyOf({ 15: 'starbase', 16: [Scout] }));
    raids.begin(16, 15);
    const way = [16];
    while (!raids.attack && way.length < 30) {
      run(intervalAt(1));
      way.push(raids.raids[0].fleet);
    }
    expect(way).toHaveLength(16);
    for (const [i, sector] of way.slice(1).entries()) {
      const columns = Math.abs(sector % 16 - way[i] % 16);
      const rows = Math.abs(Math.floor(sector / 16) - Math.floor(way[i] / 16));
      expect(columns + rows).toBe(1);
    }
  });
});

describe('An attack', () => {
  /** An attack that has just begun */
  function attacked(difficulty: number, count: number) {
    const galaxy = galaxyOf({ 0: 'starbase', 2: ships(count) });
    const game = play(galaxy, difficulty);
    game.raids.automatic = false;
    game.raids.begin(2, 0);
    game.run(intervalAt(difficulty));
    expect(game.raids.attack).not.toBeNull();
    return { galaxy, ...game };
  }

  it.each([[1, 1, 3600], [1, 3, 5400], [2, 3, 5400], [3, 4, 5580], [4, 4, 5100], [5, 4, 5100]])(
    'the countdown is 45 s and more for each ship: at difficulty %i with %i ships %i steps', (difficulty, count, steps) => {
      expect(attacked(difficulty, count).raids.attack!.stepsLeft).toBe(steps);
    });

  it('the starbase falls after exactly the countdown', () => {
    const { galaxy, raids, run, events } = attacked(1, 1);
    run(3600 - 1);
    expect(raids.attack!.stepsLeft).toBe(1);
    expect(isStarbase(galaxy, 0)).toBe(true);
    run(1);
    expect(galaxy.map[0].sectorType).toBe(SectorGridType.Empty);
    expect(galaxy.map[1].enemyTypes).toEqual([Scout]);
    expect(raids.raids).toHaveLength(0);
    run(3600);
    expect(events()).toEqual(['attack', 'lost']);
  });

  it('it goes on while the player is there', () => {
    const { run, events } = attacked(1, 1);
    run(3600, [1, 0]);
    expect(events()).toEqual(['attack', 'lost']);
  });

  it('all ships gone saves it, some do not', () => {
    const { galaxy, raids, run, events } = attacked(1, 3);
    run(100);
    galaxy.removeShip(1, Scout);
    galaxy.removeShip(1, Scout);
    expect(raids.attack!.stepsLeft).toBe(5300);
    run(1);
    expect(raids.attack!.stepsLeft).toBe(5299);
    galaxy.removeShip(1, Scout);
    run(6000);
    expect(events()).toEqual(['attack', 'saved']);
    expect(raids.raids).toHaveLength(0);
    expect(isStarbase(galaxy, 0)).toBe(true);
  });

  it('the last ship destroyed before the last step saves the starbase, and it is not lost as well', () => {
    const { galaxy, run, events } = attacked(1, 1);
    run(3600 - 1);
    galaxy.removeShip(1, Scout);
    run(1);
    expect(events()).toEqual(['attack', 'saved']);
    expect(isStarbase(galaxy, 0)).toBe(true);
  });

  it('a fleet destroyed on its way ends the raid without onSaved', () => {
    const galaxy = galaxyOf({ 0: 'starbase', 5: [Scout] });
    const { raids, run, events } = play(galaxy);
    raids.begin(5, 0);
    run(intervalAt(1));
    galaxy.removeShip(4, Scout);
    run(1);
    expect(raids.raids).toHaveLength(0);
    expect(events()).toEqual([]);
  });

  it('a starbase lost in another way ends the raid, neither saved nor lost by it', () => {
    const { galaxy, raids, run, events } = attacked(1, 1);
    galaxy.clearSector(0);
    run(1);
    expect(raids.raids).toHaveLength(0);
    expect(events()).toEqual(['attack']);
  });

  it('a fleet that is there from the start waits one interval', () => {
    const { raids, run } = play(galaxyOf({ 0: 'starbase', 1: [Scout] }));
    run(2 * intervalAt(1) - 1);
    expect(raids.raids).toMatchObject([{ fleet: 1, stepsLeft: null }]);
    run(1);
    expect(raids.attack).not.toBeNull();
  });

  it.each([
    [1, 120], [2, 100], [3, 80], [4, 60], [5, 45],
  ])('a second fleet waits for the end of the first attack and the quiet time: at difficulty %i %i s', (difficulty, quiet) => {
    const galaxy = galaxyOf({ 0: 'starbase', 2: [Scout], 125: [Scout], 127: 'starbase' });
    const { raids, run, events } = play(galaxy, difficulty);
    raids.automatic = false;
    raids.begin(2, 0);
    raids.begin(125, 127);
    run(intervalAt(difficulty));
    expect(raids.raids).toMatchObject([{ fleet: 1 }, { fleet: 126, stepsLeft: null }]);
    run(100);
    galaxy.removeShip(1, Scout);
    run(1);
    run(quiet * SECOND - 1);
    expect(events()).toEqual(['attack', 'saved']);
    expect(raids.raids).toMatchObject([{ fleet: 126, stepsLeft: null }]);
    run(1);
    expect(raids.attack).toMatchObject({ fleet: 126, starbase: 127 });
  });

  it('the quiet time also follows a lost starbase', () => {
    const { raids, run, log } = play(galaxyOf({ 0: 'starbase', 2: [Scout], 125: [Scout], 127: 'starbase' }), 3);
    raids.automatic = false;
    raids.begin(2, 0);
    raids.begin(125, 127);
    run(15000);
    const fallen = 1600 + 57 * SECOND;
    expect(log.slice(0, 3).map(([event, step]) => [event, step])).toEqual(
      [['attack', 1600], ['lost', fallen], ['attack', fallen + 80 * SECOND]]);
  });

  it('with starbasesAreSafe the countdown ends with onSaved, and the starbase stands', () => {
    const { galaxy, raids, run, events } = attacked(1, 1);
    galaxy.starbasesAreSafe = true;
    run(3600);
    expect(events()).toEqual(['attack', 'saved']);
    expect(isStarbase(galaxy, 0)).toBe(true);
    expect(galaxy.map[1].enemyTypes).toEqual([Scout]);
    expect(raids.raids).toHaveLength(0);
  });

  it('onChanged comes when a raid begins, moves, attacks and ends, and at no other time', () => {
    const { run, changes } = play(galaxyOf({ 0: 'starbase', 3: [Scout] }), 3);
    run(20000);
    // The last move and the attack are one step
    expect(changes).toEqual([1600, 3200, 4800, 4800 + 57 * SECOND]);
  });

  it('onChanged also comes when a fleet attacks that has waited, or gives up', () => {
    const waited = play(galaxyOf({ 0: 'starbase', 1: [Scout] }));
    waited.run(2 * intervalAt(1));
    expect(waited.changes).toEqual([4800, 9600]);

    const blocked = play(galaxyOf({ 0: 'starbase', 1: ships(5), 5: [Scout], 16: ships(5) }));
    blocked.raids.begin(5, 0);
    blocked.run(3 * intervalAt(1));
    expect(blocked.changes).toEqual([0, 14400]);
  });

  it('clear() forgets raids and quiet time without any event', () => {
    const { galaxy, raids, run, events, changes } = attacked(1, 1);
    galaxy.removeShip(1, Scout);
    run(1);
    const before = changes.length;
    galaxy.map[2] = { number: 3, sectorType: SectorGridType.Enemy, numberOfSectorObjects: 1, enemyTypes: [Scout] };
    raids.begin(2, 0);
    raids.clear();
    expect(raids.raids).toHaveLength(0);
    run(1);
    expect(changes).toHaveLength(before + 1); // By begin()
    raids.begin(2, 0);
    run(intervalAt(1));
    expect(events()).toEqual(['attack', 'saved', 'attack']);
  });
});

/** The same numbers in every run of the tests */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const GALAXIES = 100;
const LIMITS = [1, 1, 2, 2, 3];

it.each(DIFFICULTIES)(`in ${GALAXIES} random galaxies at difficulty %i, 20 minutes each, all rules hold`, (difficulty) => {
  const random = seeded(difficulty);
  vi.spyOn(Math, 'random').mockImplementation(random);
  const broken: string[] = [];
  let attacks = 0;
  let falls = 0;

  for (let game = 0; game < GALAXIES; game++) {
    const galaxy = new GalaxyMapModel(difficulty);
    const contents = () => galaxy.map.map((s) => `${s.sectorType} ${s.numberOfSectorObjects} ${s.enemyTypes}`);
    /** All fleets, wherever they are */
    const fleets = () => contents().filter((c) => c.startsWith('enemy')).sort().join();
    const countStarbases = () => galaxy.map.filter((_, i) => isStarbase(galaxy, i)).length;
    let known = contents();
    const fleetsAtStart = fleets();
    let starbases = countStarbases();
    let player: number[] = [];
    let step = 0;
    const attackedAt = new Map<number, number>();
    const check = (rule: string, holds: boolean) => { if (!holds) broken.push(`${rule} (galaxy ${game}, step ${step})`); };

    const raids = new FleetRaids(difficulty, galaxy, {
      onAttack: ({ starbase }) => { attacks++; attackedAt.set(starbase, step); },
      onSaved: () => check('nobody saves a starbase here', false),
      onLost: ({ starbase }) => {
        falls++;
        check('a warning long enough', step - (attackedAt.get(starbase) ?? Infinity) >= 3300);
        starbases--;
        known[starbase] = contents()[starbase];
        check('its sector is empty', known[starbase].startsWith('empty'));
      },
      onChanged: () => {
        const now = contents();
        check('no ship lost or made', fleets() === fleetsAtStart);
        check('starbases only lost by onLost', countStarbases() === starbases);
        check('the sectors of the player as they were', player.every((sector) => now[sector] === known[sector]));
        check('raids within the limit', raids.raids.length <= LIMITS[difficulty - 1]);
        check('one attack at a time', raids.raids.filter((r) => r.stepsLeft !== null).length <= 1);
        check('only small fleets', raids.raids.every((r) => galaxy.map[r.fleet].enemyTypes!.length <= 4 && isStarbase(galaxy, r.starbase)));
        known = now;
      },
    }, random);

    while (step < 20 * 60 * SECOND && broken.length === 0) {
      if (step % 600 === 0) {
        check('no change without onChanged', contents().join() === known.join());
        // Now and then the player is somewhere else, or on the way to it
        player = [Math.floor(random() * 128), Math.floor(random() * 128)];
      }
      step++;
      raids.update(player);
    }
  }
  expect(broken).toEqual([]);
  expect(attacks).toBeGreaterThan(GALAXIES);
  expect(falls).toBeGreaterThan(GALAXIES);
});
