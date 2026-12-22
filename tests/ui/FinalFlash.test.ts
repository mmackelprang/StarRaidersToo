import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalFlash } from '@/ui/FinalFlash';
import { FlashLimit } from '@/ui/FlashLimit';
import { FakeElement, stubBrowser } from '../helpers/dom';

describe('The final flash', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubBrowser();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function setUp(reducedMotion = false) {
    const matchMedia = (query: string) => ({ matches: reducedMotion && query === '(prefers-reduced-motion: reduce)' });
    Object.assign(window, { matchMedia });
    const parent = new FakeElement();
    const flash = new FinalFlash(parent.asHtml(), new FlashLimit());
    const { style } = parent.children[0];
    /** When it turned white, in ms, over 4 seconds */
    const watch = () => {
      const whites: number[] = [];
      let was = '0';
      for (let ms = 0; ms < 4000; ms += 10) {
        if (style.opacity !== '0' && was === '0') whites.push(ms);
        was = style.opacity;
        vi.advanceTimersByTime(10);
      }
      return whites;
    };
    return { flash, style, watch };
  }

  it('is white four times, and never more than three times in 1.1 s', () => {
    const { flash, style, watch } = setUp();
    expect(style.opacity).toBe('0');
    flash.play();
    const whites = watch();
    expect(whites).toHaveLength(4);
    expect(whites[3] - whites[0]).toBeGreaterThan(1100); // See FlashLimit
    expect(whites[3]).toBeLessThan(1900); // Over before the screen changes
    expect(style.opacity).toBe('0');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is one slow fade for players who want less motion', () => {
    const { flash, style, watch } = setUp(true);
    flash.play();
    expect(style.transition).toMatch(/opacity [\d.]+s/);
    expect(watch()).toHaveLength(1);
    expect(style.opacity).toBe('0');
  });

  it('can be cut short, and is dark then', () => {
    const { flash, style, watch } = setUp();
    flash.play();
    vi.advanceTimersByTime(450);
    expect(style.opacity).toBe('0.25');
    flash.stop();
    expect(style.opacity).toBe('0');
    expect(watch()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends with dispose()', () => {
    const { flash } = setUp();
    flash.play();
    flash.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
