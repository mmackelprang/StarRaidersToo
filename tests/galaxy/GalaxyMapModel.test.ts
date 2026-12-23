import { afterEach, describe, it, expect, vi } from 'vitest';
import { SectorGridType, ShipType } from '@/core/types';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';

afterEach(() => { vi.restoreAllMocks(); });

describe('GalaxyMapModel generation', () => {
  it('creates exactly 128 sectors', () => {
    const galaxy = new GalaxyMapModel(1);
    expect(galaxy.map.length).toBe(128);
  });

  it('assigns 1-based sector numbers', () => {
    const galaxy = new GalaxyMapModel(1);
    expect(galaxy.map[0].number).toBe(1);
    expect(galaxy.map[127].number).toBe(128);
  });

  it('places exactly 4 starbases', () => {
    const galaxy = new GalaxyMapModel(3);
    const starbases = galaxy.map.filter(
      (s) => s.sectorType === SectorGridType.Starbase,
    );
    expect(starbases.length).toBe(4);
  });

  it('places one starbase per quadrant', () => {
    const galaxy = new GalaxyMapModel(3);
    const starbases = galaxy.map.filter(
      (s) => s.sectorType === SectorGridType.Starbase,
    );

    // Check each starbase is in a different quadrant (0-31, 32-63, 64-95, 96-127)
    const quadrants = starbases.map((s) => {
      const idx = galaxy.map.indexOf(s);
      return Math.floor(idx / 32);
    });
    const uniqueQuadrants = new Set(quadrants);
    expect(uniqueQuadrants.size).toBe(4);
  });

  it('creates enemy sectors for Novice difficulty', () => {
    const galaxy = new GalaxyMapModel(1);
    const enemies = galaxy.map.filter(
      (s) =>
        s.sectorType === SectorGridType.Enemy ||
        s.sectorType === SectorGridType.Enemy2 ||
        s.sectorType === SectorGridType.Enemy3,
    );
    // Novice = 12 attempts, some may overlap, so count >= 1
    expect(enemies.length).toBeGreaterThan(0);
    expect(enemies.length).toBeLessThanOrEqual(12);
  });

  it('creates more enemy sectors at higher difficulty', () => {
    // Run multiple trials to account for randomness
    let noviceTotal = 0;
    let lordTotal = 0;
    const trials = 20;
    for (let i = 0; i < trials; i++) {
      noviceTotal += new GalaxyMapModel(1).currentNumberOfOccupiedSectors;
      lordTotal += new GalaxyMapModel(5).currentNumberOfOccupiedSectors;
    }
    expect(lordTotal / trials).toBeGreaterThan(noviceTotal / trials);
  });

  it('enemy sectors have valid ship types', () => {
    const galaxy = new GalaxyMapModel(3);
    const enemies = galaxy.map.filter(
      (s) =>
        s.sectorType === SectorGridType.Enemy ||
        s.sectorType === SectorGridType.Enemy2 ||
        s.sectorType === SectorGridType.Enemy3,
    );

    for (const sector of enemies) {
      expect(sector.enemyTypes).not.toBeNull();
      expect(sector.enemyTypes!.length).toBeGreaterThan(0);
      for (const t of sector.enemyTypes!) {
        expect([ShipType.Scout, ShipType.Fighter, ShipType.Destroyer]).toContain(t);
      }
    }
  });

  it('enemy sectors have ship count matching enemyTypes length', () => {
    const galaxy = new GalaxyMapModel(4);
    const enemies = galaxy.map.filter(
      (s) => s.sectorType !== SectorGridType.Empty && s.sectorType !== SectorGridType.Starbase,
    );

    for (const sector of enemies) {
      expect(sector.numberOfSectorObjects).toBe(sector.enemyTypes!.length);
    }
  });
});

describe('GalaxyMapModel occupiedSectorRatio', () => {
  it('starts at ratio 1.0', () => {
    const galaxy = new GalaxyMapModel(3);
    if (galaxy.initialNumberOfOccupiedSectors > 0) {
      expect(galaxy.occupiedSectorRatio).toBeCloseTo(1.0);
    }
  });

  it('decreases when a sector is cleared', () => {
    const galaxy = new GalaxyMapModel(3);
    const enemyIdx = galaxy.map.findIndex(
      (s) =>
        s.sectorType === SectorGridType.Enemy ||
        s.sectorType === SectorGridType.Enemy2 ||
        s.sectorType === SectorGridType.Enemy3,
    );
    if (enemyIdx >= 0) {
      const ratioBefore = galaxy.occupiedSectorRatio;
      galaxy.clearSector(enemyIdx);
      expect(galaxy.occupiedSectorRatio).toBeLessThan(ratioBefore);
    }
  });

  it('returns 0 when all sectors are cleared', () => {
    const galaxy = new GalaxyMapModel(1);
    for (let i = 0; i < 128; i++) {
      if (
        galaxy.map[i].sectorType === SectorGridType.Enemy ||
        galaxy.map[i].sectorType === SectorGridType.Enemy2 ||
        galaxy.map[i].sectorType === SectorGridType.Enemy3
      ) {
        galaxy.clearSector(i);
      }
    }
    expect(galaxy.currentNumberOfOccupiedSectors).toBe(0);
    expect(galaxy.occupiedSectorRatio).toBe(0);
  });
});

describe('GalaxyMapModel removeShip', () => {
  function galaxyWith(enemyTypes: ShipType[]) {
    const galaxy = new GalaxyMapModel(1);
    galaxy.map[5] = { number: 6, enemyTypes, numberOfSectorObjects: enemyTypes.length, sectorType: SectorGridType.Enemy3 };
    return galaxy;
  }

  it('takes out one ship of the type, and the last one clears the sector', () => {
    const galaxy = galaxyWith([ShipType.Scout, ShipType.Destroyer]);
    const occupied = galaxy.currentNumberOfOccupiedSectors;

    expect(galaxy.removeShip(5, ShipType.Scout)).toBe(false);
    expect(galaxy.map[5]).toEqual({
      number: 6, enemyTypes: [ShipType.Destroyer], numberOfSectorObjects: 1, sectorType: SectorGridType.Enemy3,
    });
    expect(galaxy.currentNumberOfOccupiedSectors).toBe(occupied);

    expect(galaxy.removeShip(5, ShipType.Destroyer)).toBe(true);
    expect(galaxy.map[5]).toEqual({
      number: 6, enemyTypes: null, numberOfSectorObjects: 0, sectorType: SectorGridType.Empty,
    });
    expect(galaxy.currentNumberOfOccupiedSectors).toBe(occupied - 1);
  });

  it('takes out only one of several ships of the type', () => {
    const galaxy = galaxyWith([ShipType.Scout, ShipType.Fighter, ShipType.Scout]);
    galaxy.removeShip(5, ShipType.Scout);
    expect(galaxy.map[5].enemyTypes).toEqual([ShipType.Fighter, ShipType.Scout]);
  });

  it('changes nothing if there is no such ship', () => {
    const galaxy = galaxyWith([ShipType.Scout]);
    expect(galaxy.removeShip(5, ShipType.Destroyer)).toBe(false);
    expect(galaxy.map[5].numberOfSectorObjects).toBe(1);

    galaxy.removeShip(5, ShipType.Scout);
    galaxy.removeShip(5, ShipType.Scout);
    expect(galaxy.map[5].numberOfSectorObjects).toBe(0);

    const starbase = galaxy.map.findIndex((s) => s.sectorType === SectorGridType.Starbase);
    expect(galaxy.removeShip(starbase, ShipType.Scout)).toBe(false);
    expect(galaxy.map[starbase].sectorType).toBe(SectorGridType.Starbase);
  });
});

describe('GalaxyMapModel moveFleet', () => {
  function galaxyWithFleet() {
    const galaxy = new GalaxyMapModel(1);
    for (let i = 0; i < 128; i++) galaxy.clearSector(i);
    galaxy.map[5] = { number: 6, enemyTypes: [ShipType.Scout, ShipType.Fighter], numberOfSectorObjects: 2, sectorType: SectorGridType.Enemy2 };
    return galaxy;
  }

  it('takes type and ships along and leaves nothing behind', () => {
    const galaxy = galaxyWithFleet();
    galaxy.moveFleet(5, 21);
    expect(galaxy.map[21]).toEqual({
      number: 22, enemyTypes: [ShipType.Scout, ShipType.Fighter], numberOfSectorObjects: 2, sectorType: SectorGridType.Enemy2,
    });
    expect(galaxy.map[5]).toEqual({ number: 6, enemyTypes: null, numberOfSectorObjects: 0, sectorType: SectorGridType.Empty });
  });

  it('refuses an occupied sector, and one without a fleet to move', () => {
    const galaxy = galaxyWithFleet();
    galaxy.map[6] = { number: 7, enemyTypes: null, numberOfSectorObjects: 1, sectorType: SectorGridType.Starbase };
    galaxy.map[4] = { number: 5, enemyTypes: [ShipType.Scout], numberOfSectorObjects: 1, sectorType: SectorGridType.Enemy };
    const before = structuredClone(galaxy.map);
    for (const [from, to] of [[5, 6], [5, 4], [5, 5], [6, 7], [8, 9]]) expect(() => galaxy.moveFleet(from, to)).toThrow(/sector/i);
    expect(galaxy.map).toEqual(before);
  });
});

describe('The enemies of a new galaxy', () => {
  const sectorsOf = (difficulty: number, galaxies: number) =>
    Array.from({ length: galaxies }, () => new GalaxyMapModel(difficulty).map.filter((s) => s.enemyTypes)).flat();

  it.each([
    [SectorGridType.Enemy, [ShipType.Scout]],
    [SectorGridType.Enemy2, [ShipType.Scout, ShipType.Fighter]],
    [SectorGridType.Enemy3, [ShipType.Scout, ShipType.Fighter, ShipType.Destroyer]],
  ])('are of these types in a sector of the type %s: %j', (type, ships) => {
    const found = sectorsOf(5, 20).filter((s) => s.sectorType === type).flatMap((s) => s.enemyTypes!);
    expect([...new Set(found)].sort()).toEqual(ships);
  });

  // iOS: init(difficulty:). A starbase in the way, or a sector drawn before, makes it one less, so here every draw hits a new one
  it.each([[1, 12, 3], [2, 15, 3], [3, 18, 4], [4, 25, 5], [5, 40, 7]])(
    'at difficulty %i: %i sectors drawn, with up to %i ships', (difficulty, sectors, ships) => {
      const draws = [0, 0, 0, 0]; // The starbases come first, and take 0, 32, 64 and 96
      const free = Array.from({ length: 128 }, (_, i) => i).filter((i) => i % 32 !== 0);
      const most = 1 - 1e-9;
      vi.spyOn(Math, 'random').mockImplementation(() => {
        // Sector, number of ships, type of the sector, type of each ship
        if (draws.length === 0) draws.push((free.shift()! + 0.5) / 128, most, 0, ...Array<number>(ships).fill(0));
        return draws.shift()!;
      });
      const galaxy = new GalaxyMapModel(difficulty);
      expect(galaxy.map.filter((s) => s.sectorType === SectorGridType.Starbase)).toHaveLength(4);
      expect(galaxy.currentNumberOfOccupiedSectors).toBe(sectors);
      expect(galaxy.map.filter((s) => s.enemyTypes).every((s) => s.numberOfSectorObjects === ships)).toBe(true);
    });
});

describe('While starbases are safe', () => {
  it('none can be cleared, but enemies can', () => {
    const galaxy = new GalaxyMapModel(1);
    const base = galaxy.map.findIndex((s) => s.sectorType === SectorGridType.Starbase);
    const enemy = galaxy.map.findIndex((s) => s.enemyTypes);
    galaxy.starbasesAreSafe = true;
    galaxy.clearSector(base);
    galaxy.clearSector(enemy);
    expect(galaxy.map[base]).toMatchObject({ sectorType: SectorGridType.Starbase, numberOfSectorObjects: 1 });
    expect(galaxy.map[enemy].sectorType).toBe(SectorGridType.Empty);
    galaxy.starbasesAreSafe = false;
    galaxy.clearSector(base);
    expect(galaxy.map[base].sectorType).toBe(SectorGridType.Empty);
  });
});
