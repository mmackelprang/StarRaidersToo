import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onHiddenTaps, onHiddenWord } from '@/input/HiddenSwitch';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

let window: EventTarget;
let listeners: AbortController;
beforeEach(() => {
  vi.useFakeTimers();
  window = stubBrowser();
  listeners = new AbortController();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('The hidden word', () => {
  const setUp = () => {
    const act = vi.fn();
    onHiddenWord(act, listeners.signal);
    return act;
  };
  const key = (code: string, fields: object = {}) => {
    const event = fakeEvent('keydown', { code, ...fields });
    window.dispatchEvent(event);
    return event;
  };
  const type = (letters: string, apart = 100) => {
    for (const letter of letters) {
      key(`Key${letter}`);
      vi.advanceTimersByTime(apart);
    }
  };

  it('acts each time it is typed, and keeps its keys from nobody', () => {
    const act = setUp();
    type('ZYLO');
    expect(act).not.toHaveBeenCalled();
    expect(key('KeyN').defaultPrevented).toBe(false);
    expect(act).toHaveBeenCalledTimes(1);
    type('N');
    expect(act).toHaveBeenCalledTimes(1);
    type('ZYLON');
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('must be typed within three seconds', () => {
    const act = setUp();
    type('ZYLON', 760);
    expect(act).not.toHaveBeenCalled();
    type('ZYLON', 740);
    expect(act).toHaveBeenCalledTimes(1);
  });

  it.each(['ZYLN', 'NOLYZ', 'ZYLAON', 'ZYLOZN'])('is not %s', (letters) => {
    const act = setUp();
    type(letters);
    expect(act).not.toHaveBeenCalled();
    type('ZYLON');
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('may be in capitals, and a letter may be held', () => {
    const act = setUp();
    for (const letter of 'ZYLON') {
      key('ShiftLeft');
      key(`Key${letter}`);
      key(`Key${letter}`, { repeat: true });
    }
    expect(act).toHaveBeenCalledTimes(1);
  });

  it('goes by what is written on the keys, or by their place if the browser does not tell', () => {
    const act = setUp();
    for (const [code, letter] of [['KeyY', 'z'], ['KeyZ', 'y'], ['KeyL', 'l'], ['KeyO', 'o'], ['KeyN', 'n']]) key(code, { key: letter });
    expect(act).toHaveBeenCalledTimes(1);
    for (const letter of 'ZYLON') key(`Key${letter}`, { key: 'Process' });
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('is not made of the shortcuts of the browser, and ends with the game', () => {
    const act = setUp();
    for (const letter of 'ZYLON') key(`Key${letter}`, { ctrlKey: true });
    listeners.abort();
    type('ZYLON');
    expect(act).not.toHaveBeenCalled();
  });
});

describe('Quick taps', () => {
  const setUp = () => {
    const act = vi.fn();
    const element = new FakeElement();
    onHiddenTaps(element.asHtml(), act, listeners.signal);
    const tap = (times: number, apart: number, pointerType = 'touch') => {
      for (let i = 0; i < times; i++) {
        element.dispatchEvent(fakeEvent('pointerdown', { pointerType }));
        vi.advanceTimersByTime(apart);
      }
    };
    return { act, tap };
  };

  it('act after five, and again after five more', () => {
    const { act, tap } = setUp();
    tap(4, 300);
    expect(act).not.toHaveBeenCalled();
    tap(1, 300);
    expect(act).toHaveBeenCalledTimes(1);
    tap(4, 300);
    expect(act).toHaveBeenCalledTimes(1);
    tap(1, 300);
    expect(act).toHaveBeenCalledTimes(2);
  });

  it('must be quick, and made by a finger', () => {
    const { act, tap } = setUp();
    tap(12, 800);
    tap(12, 100, 'mouse');
    expect(act).not.toHaveBeenCalled();
  });
});
