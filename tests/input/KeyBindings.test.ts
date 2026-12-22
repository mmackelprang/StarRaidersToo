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

const press = (code: string, repeat = false) => {
  const event = fakeEvent('keydown', { code, repeat });
  window.dispatchEvent(event);
  return event;
};

describe('Keys', () => {
  it.each([
    ['Space', 'fire'], ['KeyF', 'shields'], ['KeyV', 'view'], ['KeyG', 'map'], ['KeyT', 'tactical'], ['KeyH', 'help'], ['KeyP', 'pause'],
    ['F10', 'viewer'], ['Enter', 'warp'], ['Digit0', 'speed 0'], ['Digit9', 'speed 9'], ['Numpad3', 'speed 3'],
    ['Equal', 'change 1 false'], ['NumpadAdd', 'change 1 false'], ['Minus', 'change -1 false'], ['NumpadSubtract', 'change -1 false'],
    ['ArrowLeft', 'target -1'], ['ArrowRight', 'target 1'], ['ArrowUp', 'target -16'], ['ArrowDown', 'target 16'],
  ])('%s calls %s', (code, call) => {
    const { log } = setUp();
    press(code);
    expect(log).toEqual([call]);
  });

  it('a held key toggles once, but goes on firing and moving the target', () => {
    const { log } = setUp();
    for (const code of ['KeyF', 'KeyV', 'KeyG', 'KeyT', 'KeyP', 'KeyH', 'F10', 'Enter']) press(code, true);
    expect(log).toEqual([]);
    press('Space', true);
    press('ArrowRight', true);
    press('Equal', true); // Says so, because only the first change beeps
    expect(log).toEqual(['fire', 'target 1', 'change 1 true']);
  });

  it('Enter does not also press the map button that was clicked last', () => {
    setUp();
    expect(press('Enter').defaultPrevented).toBe(true);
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
