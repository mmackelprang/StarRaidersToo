import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { GalacticMap3D } from '@/ui/GalacticMap3D';
import { GalacticMapOverlay } from '@/ui/GalacticMapOverlay';
import { SectorGridType } from '@/core/types';
import type { Raid } from '@/galaxy/FleetRaids';
import { createProjection, sectorCorners, sectorPlace, START_VIEW } from '@/ui/GalaxyDisc';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

function setUp() {
  const parent = new FakeElement();
  const targets: number[] = [];
  const quadrants: unknown[] = [];
  const log: string[] = [];
  const game = { goesOn: true };
  const map = new GalacticMapOverlay(parent.asHtml(), {
    onTargetChanged: (index) => { targets.push(index); },
    onWarpRequested: () => { log.push('warp'); },
    onShields: () => { log.push('shields'); },
    onClose: () => { log.push('close'); },
    onDimensionChanged: () => { log.push('dimension'); },
    onQuadrantSelected: (quadrant) => { quadrants.push(quadrant); },
    mayChoose: () => game.goesOn,
  });
  const button = (text: string) => parent.all().find((e) => e.tag === 'button' && e.textContent === text)!;
  return { map, parent, log, game, targets, quadrants, button, slider: parent.all().find((e) => e.tag === 'input')! };
}

describe('Galactic map', () => {
  it('a quadrant button chooses the sector that iOS chooses', () => {
    const { targets, button } = setUp();
    for (const name of ['ALPHA', 'BETA', 'GAMMA', 'DELTA']) button(name).dispatchEvent(fakeEvent('click'));
    expect(targets).toEqual([16, 48, 80, 112]);
  });

  it('the quadrant buttons do nothing while the game does not allow it', () => {
    const { game, targets, quadrants, button, slider } = setUp();
    game.goesOn = false;
    for (const name of ['ALPHA', 'ALL']) button(name).dispatchEvent(fakeEvent('click'));
    expect([targets, quadrants, slider.min, slider.max]).toEqual([[], [], '0', '127']);
  });

  it('a target outside the chosen quadrant widens the slider, one inside does not', () => {
    const { map, targets, button, slider } = setUp();
    const galaxy = new GalaxyMapModel(1);
    button('BETA').dispatchEvent(fakeEvent('click'));
    map.updateDisplay(galaxy, 64, 50, []);
    expect([slider.min, slider.value, slider.max]).toEqual(['32', '50', '63']);
    map.updateDisplay(galaxy, 64, 100, []);
    expect([slider.min, slider.value, slider.max]).toEqual(['0', '100', '127']);
    map.navigateByDelta(1);
    expect(targets.at(-1)).toBe(101);
  });

  it('the slider leaves the arrow keys to the game', () => {
    const { slider } = setUp();
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab']) {
      const event = fakeEvent('keydown', { code });
      slider.dispatchEvent(event);
      expect(event.defaultPrevented, code).toBe(code !== 'Tab');
    }
  });

  it.each(['altKey', 'metaKey'])('and with %s left and right to the browser, which goes back and forward by them', (modifier) => {
    const { slider } = setUp();
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp']) {
      const event = fakeEvent('keydown', { code, [modifier]: true });
      slider.dispatchEvent(event);
      expect(event.defaultPrevented, code).toBe(code === 'ArrowUp');
    }
  });

  it.each([['SHIELDS', 'shields'], ['CLOSE', 'close'], ['ENGAGE WARP', 'warp']])('%s calls %s', (text, call) => {
    const { button, log } = setUp();
    button(text).dispatchEvent(fakeEvent('click'));
    expect(log).toEqual([call]);
  });

  it('a button with the focus leaves Space and Enter to the game', () => {
    const { parent } = setUp();
    for (const button of parent.all().filter((e) => e.tag === 'button')) {
      for (const [type, code] of [['keydown', 'Space'], ['keyup', 'Space'], ['keydown', 'Enter']]) {
        const event = fakeEvent(type, { code });
        button.dispatchEvent(event);
        expect(event.defaultPrevented, `${button.textContent} ${code}`).toBe(true);
      }
    }
  });
});

describe('Raids on the galactic map', () => {
  const ON_THE_WAY: Raid = { fleet: 70, starbase: 40, stepsLeft: null };
  const ATTACKING: Raid = { fleet: 91, starbase: 90, stepsLeft: 600 };

  /** The sectors with a ring on the flat map, and what each looks like */
  function openFlat() {
    const setup = setUp();
    const cells = setup.parent.all().find((e) => e.className === 'classic-map')!.children;
    const rings = () => Object.fromEntries(cells.flatMap((cell, sector) => (cell.style.outline ? [[sector, cell.style.outline]] : [])));
    return { ...setup, cells, rings, galaxy: new GalaxyMapModel(1) };
  }

  it('the flat map rings fleet and starbase, dashed on the way and thick and closed during the attack', () => {
    const { map, rings, galaxy } = openFlat();
    map.updateDisplay(galaxy, 64, 68, [ON_THE_WAY, ATTACKING]);
    const [dashed, closed] = [expect.stringMatching(/^1px dashed #ffaa00$/), expect.stringMatching(/^3px solid #ffaa00$/)];
    expect(rings()).toEqual({ 40: dashed, 70: dashed, 90: closed, 91: closed });
    map.updateDisplay(galaxy, 64, 68, [{ ...ON_THE_WAY, fleet: 69 }]);
    expect(rings()).toEqual({ 40: dashed, 69: dashed });
    map.updateDisplay(galaxy, 64, 68, []);
    expect(rings()).toEqual({});
  });

  it('the ring leaves the marks of ship and target as they are', () => {
    const { map, cells, galaxy } = openFlat();
    const marks = () => [70, 40].map((sector) => cells[sector].style.background);
    map.updateDisplay(galaxy, 70, 40, []);
    const before = marks();
    map.updateDisplay(galaxy, 70, 40, [ON_THE_WAY]);
    expect(marks()).toEqual(before);
  });

  it('a raid outside the chosen quadrant leaves quadrant and target alone', () => {
    const { map, button, slider, rings, galaxy } = openFlat();
    button('BETA').dispatchEvent(fakeEvent('click'));
    map.updateDisplay(galaxy, 64, 50, [ATTACKING]);
    expect([slider.min, slider.value, slider.max]).toEqual(['32', '50', '63']);
    expect(Object.keys(rings())).toEqual(['90', '91']);
  });

  it('a raid that moves does not end a drag on the map in 3D', () => {
    const { map, parent, targets, galaxy } = openFlat();
    map.updateDisplay(galaxy, 64, 68, [ON_THE_WAY]);
    map.show();
    const canvas = parent.all().find((e) => e.tag === 'canvas')!;
    const finger = (type: string, clientX: number) => canvas.dispatchEvent(fakeEvent(type, { pointerId: 1, clientX, clientY: 75 }));
    const { turn } = map['view3D'];
    finger('pointerdown', 60);
    finger('pointermove', 70);
    map.updateDisplay(galaxy, 64, 68, [{ ...ON_THE_WAY, fleet: 69 }]);
    finger('pointermove', 90);
    finger('pointerup', 90);
    expect(map['view3D'].turn - turn).toBeCloseTo((30 * Math.PI) / 180);
    expect(targets).toEqual([]);
  });

  it('a map in 3D that is made later shows them too', () => {
    const { map, button, galaxy } = openFlat();
    const update = vi.spyOn(GalacticMap3D.prototype, 'update');
    map.show();
    button('2D').dispatchEvent(fakeEvent('click'));
    map.updateDisplay(galaxy, 64, 68, [ATTACKING]);
    expect(update).not.toHaveBeenCalled();
    button('3D').dispatchEvent(fakeEvent('click'));
    expect(update.mock.calls.map((args) => args.at(-1))).toEqual([[ATTACKING]]);
    update.mockRestore();
  });
});

describe('The map in 3D', () => {
  function open() {
    const setup = setUp();
    const canvases = () => setup.parent.all().filter((e) => e.tag === 'canvas');
    const grid = setup.parent.all().find((e) => e.className === 'classic-map')!;
    setup.map.updateDisplay(new GalaxyMapModel(1), 64, 68, []);
    setup.map.show();
    const swap = (to: string) => setup.button(to).dispatchEvent(fakeEvent('click'));
    return { ...setup, canvases, grid, swap };
  }

  it('starts in 3D as on iOS, swaps at the button, which then offers the way back', () => {
    const { swap, canvases, grid, log } = open();
    expect([canvases().length, grid.style.display]).toEqual([1, 'none']);
    swap('2D');
    expect([canvases().length, grid.style.display]).toEqual([0, 'grid']);
    swap('3D');
    expect([canvases().length, grid.style.display]).toEqual([1, 'none']);
    expect(log).toEqual(['dimension', 'dimension']);
  });

  it('does not swap while the game is paused', () => {
    const { swap, canvases, log, game } = open();
    game.goesOn = false;
    swap('2D');
    expect([canvases().length, log]).toEqual([1, []]);
  });

  it('closed it is gone, and opened again it is what the player chose', () => {
    const { swap, canvases, grid, map } = open();
    map.hide();
    expect(canvases()).toEqual([]);
    map.show();
    expect(canvases()).toHaveLength(1);
    swap('2D');
    map.hide();
    map.show();
    expect([canvases().length, grid.style.display]).toEqual([0, 'grid']);
  });

  it('opening, swapping and closing 20 times leaves nothing more behind than once', () => {
    const { swap, map, parent } = open();
    map.hide();
    const before = parent.all().length;
    for (let i = 0; i < 20; i++) {
      map.show();
      swap('2D');
      swap('3D');
      map.hide();
    }
    expect(parent.all()).toHaveLength(before);
  });

  /** Taps the middle of what the player sees of a sector, and returns what that chooses */
  function openToTap() {
    const { canvases, targets, map, button } = open();
    const galaxy = new GalaxyMapModel(1);
    for (const sector of galaxy.map) sector.sectorType = SectorGridType.Empty;
    const at = createProjection(START_VIEW, { width: 150, height: 150 });
    const CORNERS = { top: [4, 5, 6, 7], outside: [1, 3, 5, 7] };
    /** `aside`: how many pixels a finger misses it by */
    const tap = (sector: number, side: 'top' | 'outside' | 'blip', aside = 0) => {
      const seen = side === 'blip' ? [sectorPlace(sector)] : CORNERS[side].map((i) => sectorCorners(sector)[i]);
      const places = seen.map(at);
      const [clientX, clientY] = [aside, 0].map((miss, axis) => miss + places.reduce((sum, place) => sum + place[axis], 0) / places.length);
      targets.length = 0;
      for (const type of ['pointerdown', 'pointerup']) canvases()[0].dispatchEvent(fakeEvent(type, { pointerId: 1, clientX, clientY }));
      return targets.at(-1);
    };
    return { map, galaxy, tap, button };
  }
  const row = (first: number) => Array.from({ length: 16 }, (_, column) => first + column);

  it('a tap on the side of a sector that can be seen chooses it', () => {
    const { map, galaxy, tap, button } = openToTap();
    map.updateDisplay(galaxy, -1, -1, []);
    const upper = [0, 32, 64, 96].flatMap(row);
    expect(upper.map((sector) => tap(sector, 'top'))).toEqual(upper);
    // The lower layer. At both ends it is behind the next column of the upper one, until the player turns the map
    const middle = (first: number) => row(first).slice(1, -1);
    expect(middle(16).map((sector) => tap(sector, 'outside'))).toEqual(middle(16));
    // Of the inner quadrants it can be seen when one is chosen
    for (const [name, first] of [['BETA', 48], ['GAMMA', 80], ['DELTA', 112]] as const) {
      button(name).dispatchEvent(fakeEvent('click'));
      map.updateDisplay(galaxy, -1, first - 9, []); // The target is drawn over its neighbours, so not one of the lower layer
      expect(middle(first).map((sector) => tap(sector, 'outside')), name).toEqual(middle(first));
    }
  });

  it('a tap on an enemy or a starbase chooses its sector, whatever is in front of it', () => {
    const { map, galaxy, tap } = openToTap();
    for (const sector of [40, 58, 70, 90, 100, 127]) {
      galaxy.map[sector].sectorType = sector % 2 ? SectorGridType.Enemy : SectorGridType.Starbase;
    }
    map.updateDisplay(galaxy, -1, -1, []);
    for (const sector of [40, 58, 70, 90, 100, 127]) expect(tap(sector, 'blip')).toBe(sector);
    expect(tap(58, 'blip', 10)).toBe(58);
  });

  it('a tap chooses nothing outside the chosen quadrant', () => {
    const { map, galaxy, tap, button } = openToTap();
    button('BETA').dispatchEvent(fakeEvent('click'));
    map.updateDisplay(galaxy, 64, 48, []);
    for (const sector of row(0)) expect([undefined, ...row(32), ...row(48)]).toContain(tap(sector, 'top'));
    expect(tap(40, 'top')).toBe(40);
  });

  it('dragging and pinching choose nothing', () => {
    const { canvases, targets } = open();
    const finger = (type: string, pointerId: number, clientX: number) =>
      canvases()[0].dispatchEvent(fakeEvent(type, { pointerId, clientX, clientY: 75 }));
    finger('pointerdown', 1, 60);
    finger('pointermove', 1, 90);
    finger('pointerup', 1, 90);
    finger('pointerdown', 1, 60);
    finger('pointerdown', 2, 80);
    finger('pointerup', 2, 80);
    finger('pointerup', 1, 60);
    expect(targets).toEqual([]);
  });
});
