import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { GalacticMap3D, visibleSides } from '@/ui/GalacticMap3D';
import { createProjection, placeOnScreen, sectorCorners, sectorPlace, START_VIEW, type DiscView } from '@/ui/GalaxyDisc';
import type { Raid } from '@/galaxy/FleetRaids';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

const SCREEN = { width: 640, height: 320 };
const at = (sector: number, view: Partial<DiscView> = {}) => placeOnScreen({ ...START_VIEW, ...view }, SCREEN, sector);

describe('The disc of the galaxy', () => {
  // Read from galacticmap.scn: the nodes 1, 16, 17, 40, 97 and 128, counted from 0
  it.each([
    [0, [4.23, 2.998, 0.29]],
    [15, [-4.233, 3.082, 0.29]],
    [16, [4.23, 2.998, -0.29]],
    [39, [0.305, 4.542, 0.29]],
    [96, [2.953, 1.978, 0.29]],
    [127, [-2.914, 2.039, -0.296]],
  ])('sector %i is where iOS has it', (sector, [x, y, z]) => {
    const place = sectorPlace(sector);
    expect(Math.hypot(place.x - x, place.y - y, place.z - z)).toBeLessThan(0.07);
  });

  it('is not mirrored: within each row the sectors go from left to right, as on the flat map', () => {
    for (let sector = 0; sector < 128; sector++) {
      if (sector % 16 < 15) expect(at(sector)[0]).toBeLessThan(at(sector + 1)[0]);
    }
  });

  it('has the second row of a quadrant below the first, and Alpha at the front', () => {
    for (const quadrant of [0, 32, 64, 96]) expect(at(quadrant + 24)[1]).toBeGreaterThan(at(quadrant + 8)[1] + 5);
    for (const quadrant of [0, 32, 64]) expect(at(quadrant + 8)[1]).toBeGreaterThan(at(quadrant + 40)[1] + 3);
  });

  it('shows the sides that face the player: seen from above, top and outside at the front, top and inside at the back', () => {
    const sides = (turn: number) => {
      const project = createProjection({ ...START_VIEW, turn }, SCREEN);
      return visibleSides(sectorCorners(7).map(project)).map(({ name }) => name).filter((name) => !name.endsWith('column'));
    };
    expect(sides(START_VIEW.turn)).toEqual(['top', 'outside']);
    expect(sides(0)).toEqual(['top', 'inside']);
  });

  it.each([[640, 320], [370, 400], [457, 228], [300, 500]])('every sector is on a screen of %i x %i, whichever way it is turned', (width, height) => {
    for (let turn = 0; turn < 2 * Math.PI; turn += 0.2) {
      for (let sector = 0; sector < 128; sector++) {
        const [x, y] = placeOnScreen({ ...START_VIEW, turn }, { width, height }, sector);
        expect(x > 0 && x < width && y > 0 && y < height, `${sector} at ${x}, ${y}`).toBe(true);
      }
    }
  });
});

describe('Fingers on the 3D map', () => {
  beforeEach(() => { stubBrowser(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  function setUp() {
    const parent = new FakeElement();
    const view = { ...START_VIEW };
    const chosen: number[] = [];
    const game = { goesOn: true };
    const map = new GalacticMap3D(parent.asHtml(), view, { mayChoose: () => game.goesOn, onSectorSelected: (sector) => { chosen.push(sector); } });
    map.update(new GalaxyMapModel(1), 64, 68, { min: 0, max: 127 }, []);
    const canvas = parent.children[0];
    const finger = (type: string, pointerId: number, clientX: number, clientY = 75) =>
      canvas.dispatchEvent(fakeEvent(type, { pointerId, clientX, clientY }));
    return { map, parent, canvas, view, chosen, game, finger };
  }

  it('dragging turns it by a degree per pixel, and the near side follows the finger', () => {
    const { view, finger } = setUp();
    finger('pointerdown', 1, 60);
    finger('pointermove', 1, 90, 80);
    expect(view.turn - START_VIEW.turn).toBeCloseTo((30 * Math.PI) / 180);
    expect(view.tilt).toBeCloseTo((5 * Math.PI) / 180);
    const front = 8; // Alpha, in the middle of the near side
    expect(at(front, view)[0]).toBeGreaterThan(at(front)[0]);
    expect(at(front, { tilt: view.tilt })[1]).toBeGreaterThan(at(front)[1]);
    finger('pointerup', 1, 90);
    finger('pointermove', 1, 140);
    expect(view.turn - START_VIEW.turn).toBeCloseTo((30 * Math.PI) / 180);
  });

  it('tilts from -0.4 to 0.2, as mapPan() does', () => {
    const { view, finger } = setUp();
    finger('pointerdown', 1, 60);
    finger('pointermove', 1, 60, 500);
    expect(view.tilt).toBe(0.2);
    finger('pointermove', 1, 60, -500);
    expect(view.tilt).toBe(-0.4);
  });

  it('two fingers zoom from 0.75 to 1.2, and do not turn', () => {
    const { view, finger } = setUp();
    finger('pointerdown', 1, 60);
    finger('pointerdown', 2, 80);
    finger('pointermove', 2, 82);
    expect(view.zoom).toBeCloseTo(1.1);
    finger('pointermove', 2, 140);
    expect(view.zoom).toBe(1.2);
    finger('pointermove', 2, 61);
    expect(view.zoom).toBe(0.75);
    expect(view.turn).toBe(START_VIEW.turn);
  });

  it('the finger that is left after a pinch turns it from where it is', () => {
    const { view, chosen, finger } = setUp();
    finger('pointerdown', 1, 60);
    finger('pointerdown', 2, 80);
    finger('pointercancel', 2, 80);
    finger('pointermove', 1, 61);
    expect(view.turn - START_VIEW.turn).toBeCloseTo(Math.PI / 180);
    finger('pointerup', 1, 61);
    expect(chosen).toEqual([]);
  });

  it('forgets a finger whose end the browser did not tell when the next one is the first on the screen', () => {
    const { view, canvas, finger } = setUp();
    finger('pointerdown', 1, 60);
    canvas.dispatchEvent(fakeEvent('pointerdown', { pointerId: 2, clientX: 80, clientY: 75, isPrimary: true }));
    finger('pointermove', 2, 90);
    expect(view.turn - START_VIEW.turn).toBeCloseTo((10 * Math.PI) / 180);
    expect(view.zoom).toBe(1);
  });

  it('the wheel zooms too', () => {
    const { view, canvas } = setUp();
    canvas.dispatchEvent(fakeEvent('wheel', { deltaY: -100 }));
    expect(view.zoom).toBeCloseTo(1.1);
  });

  it('stands still in a pause', () => {
    const { view, chosen, canvas, game, finger } = setUp();
    game.goesOn = false;
    finger('pointerdown', 1, 60);
    finger('pointermove', 1, 90);
    finger('pointerup', 1, 90);
    finger('pointerdown', 1, 60);
    finger('pointerup', 1, 60);
    canvas.dispatchEvent(fakeEvent('wheel', { deltaY: -100 }));
    expect(view).toEqual(START_VIEW);
    expect(chosen).toEqual([]);
  });

  it('dispose() removes picture and listeners', () => {
    const { map, parent, canvas, view } = setUp();
    map.dispose();
    expect(parent.children).toEqual([]);
    canvas.dispatchEvent(fakeEvent('wheel', { deltaY: -100 }));
    expect(view).toEqual(START_VIEW);
  });
});

describe('Raids on the map in 3D', () => {
  const ALL = { min: 0, max: 127 };
  const ON_THE_WAY: Raid = { fleet: 70, starbase: 40, stepsLeft: null };
  const ATTACKING: Raid = { fleet: 91, starbase: 90, stepsLeft: 600 };

  beforeEach(() => { stubBrowser(); });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  interface Stroke { arc: number[] | null; dashed: boolean; width: number; colour: string; alpha: number }

  /** A canvas that notes every line. Only rings are drawn with arc() */
  function setUp() {
    const strokes: Stroke[] = [];
    let arc: number[] | null = null;
    let dash: number[] = [];
    const ctx: Record<string, unknown> = {
      beginPath: () => { arc = null; },
      arc: (...args: number[]) => { arc = args; },
      setLineDash: (pattern: number[]) => { dash = pattern; },
      stroke: () => {
        strokes.push({
          arc, dashed: dash.length > 0, width: ctx.lineWidth as number, colour: ctx.strokeStyle as string, alpha: ctx.globalAlpha as number,
        });
      },
    };
    for (const name of ['clearRect', 'fillRect', 'lineTo', 'closePath', 'fill', 'setTransform']) ctx[name] = () => {};
    vi.spyOn(FakeElement.prototype, 'getContext').mockReturnValue(ctx);

    const map = new GalacticMap3D(new FakeElement().asHtml(), { ...START_VIEW }, { mayChoose: () => true, onSectorSelected: () => {} });
    const draw = (raids: readonly Raid[], available = ALL) => {
      map.update(new GalaxyMapModel(1), 64, 68, available, raids);
      strokes.length = 0;
      map.render(0);
      return strokes;
    };
    /** By sector: the rings around its middle */
    const rings = (raids: readonly Raid[], available = ALL) => Object.fromEntries(draw(raids, available).flatMap(({ arc: ring, ...look }) => {
      if (!ring) return [];
      const sector = Array.from({ length: 128 }, (_, i) => placeOnScreen(START_VIEW, { width: 150, height: 150 }, i))
        .findIndex(([x, y]) => Math.hypot(x - ring[0], y - ring[1]) < 0.01);
      return [[sector, look]];
    }));
    return { draw, rings };
  }

  it('fleet and starbase get a ring, dashed on the way and thicker and closed during the attack, and none afterwards', () => {
    const { rings } = setUp();
    const seen = rings([ON_THE_WAY, ATTACKING]);
    expect(Object.keys(seen)).toEqual(['40', '70', '90', '91']);
    for (const sector of [40, 70]) expect(seen[sector]).toMatchObject({ dashed: true, colour: '#ffaa00', alpha: 1 });
    for (const sector of [90, 91]) expect(seen[sector]).toMatchObject({ dashed: false, colour: '#ffaa00', alpha: 1 });
    expect(seen[90].width).toBeGreaterThanOrEqual(2 * seen[40].width);
    expect(rings([])).toEqual({});
  });

  it('the rings lie over all sectors and under all enemies and starbases, and nothing else is dashed, in the next picture either', () => {
    const { draw } = setUp();
    for (let picture = 0; picture < 2; picture++) {
      const strokes = draw([ON_THE_WAY]);
      const kinds = strokes.map(({ arc, width }) => (arc ? 'ring' : width === 1 ? 'blip' : 'sector'));
      // Two rings, each with its edge
      expect(kinds.filter((kind, i) => kind !== kinds[i - 1])).toEqual(['sector', 'ring', 'blip']);
      expect(kinds.filter((kind) => kind === 'ring')).toHaveLength(4);
      expect(strokes.filter(({ dashed }) => dashed)).toHaveLength(2);
    }
  });

  it('each ring lies on a black edge, a pixel wider on both sides, that is closed', () => {
    const { draw } = setUp();
    const strokes = draw([ON_THE_WAY, ATTACKING]).filter(({ arc }) => arc);
    expect(strokes).toHaveLength(8);
    for (let i = 0; i < strokes.length; i += 2) {
      const [edge, ring] = [strokes[i], strokes[i + 1]];
      expect(edge).toEqual({ arc: ring.arc, dashed: false, width: ring.width + 2, colour: '#000', alpha: ring.alpha });
    }
  });

  it('a ring outside the chosen quadrant is fainter, but can still be seen', () => {
    const { rings } = setUp();
    const { 40: starbase, 70: fleet } = rings([ON_THE_WAY], { min: 32, max: 63 });
    expect([starbase.alpha, fleet.alpha]).toEqual([1, 0.25]);
  });
});
