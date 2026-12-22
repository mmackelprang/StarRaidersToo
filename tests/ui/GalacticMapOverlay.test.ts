import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GalacticMapOverlay } from '@/ui/GalacticMapOverlay';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

function setUp() {
  const parent = new FakeElement();
  const targets: number[] = [];
  const quadrants: unknown[] = [];
  const game = { goesOn: true };
  new GalacticMapOverlay(parent.asHtml(), {
    onTargetChanged: (index) => { targets.push(index); },
    onWarpRequested: () => {},
    onQuadrantSelected: (quadrant) => { quadrants.push(quadrant); },
    mayChoose: () => game.goesOn,
  });
  const button = (text: string) => parent.all().find((e) => e.tag === 'button' && e.textContent === text)!;
  return { game, targets, quadrants, button, slider: parent.all().find((e) => e.tag === 'input')! };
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

  it('the slider leaves the arrow keys to the game', () => {
    const { slider } = setUp();
    for (const code of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab']) {
      const event = fakeEvent('keydown', { code });
      slider.dispatchEvent(event);
      expect(event.defaultPrevented, code).toBe(code !== 'Tab');
    }
  });
});
