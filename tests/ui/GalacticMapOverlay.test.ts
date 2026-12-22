import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GalaxyMapModel } from '@/galaxy/GalaxyMapModel';
import { GalacticMapOverlay } from '@/ui/GalacticMapOverlay';
import { placeOnScreen, START_VIEW } from '@/ui/GalaxyDisc';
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
    map.updateDisplay(galaxy, 64, 50);
    expect([slider.min, slider.value, slider.max]).toEqual(['32', '50', '63']);
    map.updateDisplay(galaxy, 64, 100);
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

describe('The map in 3D', () => {
  function open() {
    const setup = setUp();
    const canvases = () => setup.parent.all().filter((e) => e.tag === 'canvas');
    const grid = setup.parent.all().find((e) => e.className === 'classic-map')!;
    setup.map.updateDisplay(new GalaxyMapModel(1), 64, 68);
    setup.map.show();
    const swap = (to: string) => setup.button(to).dispatchEvent(fakeEvent('click'));
    return { ...setup, canvases, grid, swap };
  }

  it('starts flat, swaps at the button, which then offers the way back', () => {
    const { swap, canvases, grid, log } = open();
    expect([canvases().length, grid.style.display]).toEqual([0, 'grid']);
    swap('3D');
    expect([canvases().length, grid.style.display]).toEqual([1, 'none']);
    swap('2D');
    expect([canvases().length, grid.style.display]).toEqual([0, 'grid']);
    expect(log).toEqual(['dimension', 'dimension']);
  });

  it('does not swap while the game is paused', () => {
    const { swap, canvases, log, game } = open();
    game.goesOn = false;
    swap('3D');
    expect([canvases().length, log]).toEqual([0, []]);
  });

  it('closed it is gone, and opened again it is still 3D', () => {
    const { swap, canvases, map } = open();
    swap('3D');
    map.hide();
    expect(canvases()).toEqual([]);
    map.show();
    expect(canvases()).toHaveLength(1);
  });

  it('opening, swapping and closing 20 times leaves nothing more behind than once', () => {
    const { swap, map, parent } = open();
    swap('3D');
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

  it('a tap chooses the sector there, but none outside the chosen quadrant', () => {
    const { swap, canvases, targets, button } = open();
    swap('3D');
    const tap = (sector: number) => {
      const [clientX, clientY] = placeOnScreen(START_VIEW, { width: 150, height: 150 }, sector);
      for (const type of ['pointerdown', 'pointerup']) canvases()[0].dispatchEvent(fakeEvent(type, { pointerId: 1, clientX, clientY }));
    };
    for (const sector of [0, 15, 16, 64, 127]) tap(sector);
    expect(targets).toEqual([0, 15, 16, 64, 127]);
    button('BETA').dispatchEvent(fakeEvent('click'));
    targets.length = 0;
    tap(0);
    tap(40);
    expect(targets.every((sector) => sector >= 32 && sector < 64)).toBe(true);
    expect(targets.at(-1)).toBe(40);
  });

  it('dragging and pinching choose nothing', () => {
    const { swap, canvases, targets } = open();
    swap('3D');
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
