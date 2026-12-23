import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { GalacticMap3D, visibleSides } from '@/ui/GalacticMap3D';
import { createProjection, placeOnScreen, sectorCorners, sectorPlace, START_VIEW, type DiscView } from '@/ui/GalaxyDisc';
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
    map.update(new GalaxyMapModel(1), 64, 68, { min: 0, max: 127 });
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
