import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TouchControls } from '@/input/TouchControls';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

function setUp() {
  const log: string[] = [];
  const note = (name: string) => () => { log.push(name); };
  const parent = new FakeElement();
  const touch = new TouchControls(parent.asHtml(), {
    fire: note('fire'),
    toggleShields: note('shields'),
    toggleView: note('view'),
    toggleMap: note('map'),
    toggleTactical: note('tactical'),
    changeSpeed: (delta) => { log.push(`speed ${delta}`); },
    togglePause: note('pause'),
  });
  const buttons = () => parent.all().filter((e) => e.tag === 'button');
  const button = (text: string) => buttons().find((e) => e.textContent === text)!;
  const isShown = (text: string) => {
    for (let at: FakeElement | null = button(text) ?? null; at; at = at.parentElement) if (at.style.display === 'none') return false;
    return button(text) !== undefined;
  };
  return { touch, log, parent, button, buttons, isShown };
}

const BUTTONS: [string, string][] = [
  ['FIRE', 'fire'], ['SHIELDS', 'shields'], ['VIEW', 'view'], ['MAP', 'map'], ['TAC', 'tactical'],
  ['SPEED +', 'speed 1'], ['SPEED \u2212', 'speed -1'], ['PAUSE', 'pause'],
];

describe('Touch buttons', () => {
  it.each(BUTTONS)('%s calls %s once for one touch, whatever the browser makes of it', (text, call) => {
    const { button, log } = setUp();
    for (const type of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'mousedown', 'mouseup']) button(text).dispatchEvent(fakeEvent(type));
    button(text).dispatchEvent(fakeEvent('click', { detail: 1 }));
    expect(log).toEqual([call]);
  });

  it.each(BUTTONS)('%s can be pressed by a screen reader, which only clicks', (text, call) => {
    const { button, log } = setUp();
    button(text).dispatchEvent(fakeEvent('click', { detail: 0 }));
    expect(log).toEqual([call]);
  });

  it('a click without a number right after a touch belongs to that touch', () => {
    const { button, log } = setUp();
    button('FIRE').dispatchEvent(fakeEvent('pointerdown'));
    button('FIRE').dispatchEvent(fakeEvent('click', { detail: 0 }));
    expect(log).toEqual(['fire']);
  });

  it('a touch makes no click, scrolling, zoom or selection', () => {
    const { button } = setUp();
    for (const [text] of BUTTONS) {
      const event = fakeEvent('touchstart');
      button(text).dispatchEvent(event);
      expect(event.defaultPrevented, text).toBe(true);
      expect(button(text).style).toMatchObject({ touchAction: 'none', userSelect: 'none' });
    }
  });

  it('only the first button of a mouse presses', () => {
    const { button, log } = setUp();
    button('FIRE').dispatchEvent(fakeEvent('pointerdown', { button: 2 }));
    expect(log).toEqual([]);
  });

  it('a button with the focus leaves Space and Enter to the game, but not Tab', () => {
    const { button } = setUp();
    for (const type of ['keydown', 'keyup']) {
      for (const [code, isTaken] of [['Space', true], ['Enter', true], ['Tab', false]] as const) {
        const event = fakeEvent(type, { code });
        button('FIRE').dispatchEvent(event);
        expect(event.defaultPrevented, `${type} ${code}`).toBe(isTaken);
      }
    }
  });

  it('are hidden at first, and PAUSE does not depend on the others', () => {
    const { touch, isShown } = setUp();
    expect([isShown('FIRE'), isShown('PAUSE')]).toEqual([false, false]);
    touch.show();
    touch.setPause(true, false);
    expect([isShown('FIRE'), isShown('PAUSE')]).toEqual([true, true]);
    touch.hide();
    touch.setPause(true, true);
    expect([isShown('FIRE'), isShown('RESUME')]).toEqual([false, true]);
    touch.setPause(false, false);
    expect(isShown('PAUSE')).toBe(false);
  });

  it('dispose() takes everything away', () => {
    const { touch, parent } = setUp();
    touch.dispose();
    expect(parent.children).toEqual([]);
  });
});
