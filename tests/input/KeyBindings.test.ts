import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { bindKeys } from '@/input/KeyBindings';
import { fakeEvent, stubBrowser } from '../helpers/dom';

let window: EventTarget;
beforeEach(() => { window = stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

function setUp() {
  const log: string[] = [];
  const note = (name: string) => (...args: unknown[]) => { log.push([name, ...args].join(' ')); };
  const listeners = new AbortController();
  bindKeys({
    fire: note('fire'),
    toggleShields: note('shields'),
    toggleView: note('view'),
    toggleMap: note('map'),
    toggleTactical: note('tactical'),
    setSpeed: note('speed'),
    changeSpeed: note('change'),
    moveTarget: note('target'),
    engageWarp: note('warp'),
    togglePause: note('pause'),
  }, { toggleHelp: note('help'), toggleViewer: note('viewer') }, listeners.signal);
  return { log, listeners };
}

const press = (code: string, repeat = false, modifiers: object = {}) => {
  const event = fakeEvent('keydown', { code, repeat, ...modifiers });
  window.dispatchEvent(event);
  return event;
};

describe('Keys', () => {
  it.each([
    ['Space', 'fire'], ['KeyF', 'shields'], ['KeyV', 'view'], ['KeyG', 'map'], ['KeyT', 'tactical'], ['KeyH', 'help'], ['KeyP', 'pause'],
    ['F10', 'viewer'], ['Enter', 'warp'], ['NumpadEnter', 'warp'], ['Digit0', 'speed 0'], ['Digit9', 'speed 9'], ['Numpad3', 'speed 3'],
    ['Equal', 'change 1 false'], ['NumpadAdd', 'change 1 false'], ['Minus', 'change -1 false'], ['NumpadSubtract', 'change -1 false'],
    ['ArrowLeft', 'target -1'], ['ArrowRight', 'target 1'], ['ArrowUp', 'target -16'], ['ArrowDown', 'target 16'],
  ])('%s calls %s', (code, call) => {
    const { log } = setUp();
    press(code);
    expect(log).toEqual([call]);
  });

  it('a held key toggles once, but goes on firing and moving the target', () => {
    const { log } = setUp();
    for (const code of ['KeyF', 'KeyV', 'KeyG', 'KeyT', 'KeyP', 'KeyH', 'F10', 'Enter', 'NumpadEnter']) press(code, true);
    expect(log).toEqual([]);
    press('Space', true);
    press('ArrowRight', true);
    press('Equal', true); // Says so, because only the first change beeps
    expect(log).toEqual(['fire', 'target 1', 'change 1 true']);
  });

  it.each(['Enter', 'NumpadEnter'])('%s does not also press the map button that was clicked last', (code) => {
    setUp();
    expect(press(code).defaultPrevented).toBe(true);
  });

  it.each(['ctrlKey', 'altKey', 'metaKey'])('with %s they belong to the browser', (modifier) => {
    const { log } = setUp();
    for (const code of ['Space', 'KeyF', 'KeyV', 'KeyG', 'KeyT', 'KeyP', 'KeyH', 'Equal', 'Minus', 'NumpadAdd', 'Digit0', 'Digit3', 'ArrowLeft', 'Enter', 'F10']) {
      expect(press(code, false, { [modifier]: true }).defaultPrevented).toBe(false);
    }
    expect(log).toEqual([]);
  });

  it.each(['ctrlKey', 'altKey', 'metaKey'])('a key that began with %s does nothing when it is held longer, until it is pressed again', (modifier) => {
    const { log } = setUp();
    for (const code of ['Digit0', 'Space', 'Minus', 'ArrowLeft']) {
      press(code, false, { [modifier]: true });
      press(code, true, { [modifier]: true });
      press(code, true);
      press(code, true);
    }
    expect(log).toEqual([]);
    press('Space');
    press('Space', true);
    expect(log).toEqual(['fire', 'fire']);
  });

  it('a held key goes on after a shortcut with another one', () => {
    const { log } = setUp();
    press('Space');
    press('Space', true, { ctrlKey: true });
    press('Space', true);
    expect(log).toEqual(['fire', 'fire']);
  });

  it('with Shift they work, as + needs it on some keyboards', () => {
    const { log } = setUp();
    press('Equal', false, { shiftKey: true });
    press('KeyF', false, { shiftKey: true });
    expect(log).toEqual(['change 1 false', 'shields']);
  });

  it('a new game does not double them, and the old one no longer acts', () => {
    const games = [setUp()];
    for (let i = 0; i < 2; i++) {
      games.at(-1)!.listeners.abort();
      games.push(setUp());
    }
    press('KeyF');
    expect(games.map(({ log }) => log)).toEqual([[], [], ['shields']]);
  });
});
