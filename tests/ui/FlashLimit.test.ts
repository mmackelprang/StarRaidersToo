import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FinalFlash } from '@/ui/FinalFlash';
import { FlashLimit } from '@/ui/FlashLimit';
import { HudOverlay } from '@/ui/HudOverlay';
import { FakeElement, stubBrowser } from '../helpers/dom';

/** The shield flash and the final flash on one screen, watched every 5 ms */
function setUp(reducedMotion = false) {
  Object.assign(window, { matchMedia: () => ({ matches: reducedMotion }) });
  const parent = new FakeElement();
  const limit = new FlashLimit();
  const hud = new HudOverlay(parent.asHtml(), limit);
  hud.setShields(true);
  const final = new FinalFlash(parent.asHtml(), limit);
  const elements = parent.all(); // Also after they are taken off the page
  const find = (name: string) => elements.find((e) => e.className === name)!.style;
  const alphaOf = () => Number(/([\d.]+)\)$/.exec(find('shield-tint').background)![1]);
  const shieldIsLit = () => alphaOf() > 0.14;
  const finalIsLit = () => find('final-flash').opacity !== '0';
  const lit = { shield: false, final: false };
  const starts: { ms: number; what: 'shield' | 'final' }[] = [];
  let ms = 0;
  const look = () => {
    const now = { shield: shieldIsLit(), final: finalIsLit() };
    for (const what of ['shield', 'final'] as const) if (now[what] && !lit[what]) starts.push({ ms, what });
    Object.assign(lit, now);
  };
  return {
    hud,
    final,
    starts,
    tint: () => find('shield-tint'),
    shieldIsLit,
    hit: () => { hud.shieldFlash(); look(); },
    end: () => { hud.endShieldFlash(); final.play(); look(); },
    pass: (time: number) => {
      for (const until = ms + time; ms < until;) {
        vi.advanceTimersByTime(5);
        ms += 5;
        look();
      }
    },
    /**
     * The most flashes that begin within 1.1 s. More than the second that matters, because a flash is seen only
     * when the browser draws it, and that may be a slow frame later (12 a second: 83 ms)
     */
    worst: () => Math.max(0, ...starts.map(({ ms: from }) => starts.filter((s) => s.ms >= from && s.ms <= from + 1100).length)),
  };
}

describe('Flashes of the whole screen', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    stubBrowser();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('one hit flashes twice', () => {
    const { hit, pass, starts } = setUp();
    hit();
    pass(1500);
    expect(starts).toHaveLength(2);
  });

  it.each([60, 130, 200, 350, 500, 700])('hits every %i ms give three in any 1.1 s at most, and still some', (every) => {
    const { hit, pass, starts, worst } = setUp();
    for (let i = 0; i < 20; i++) {
      hit();
      pass(every);
    }
    pass(1000);
    expect(worst()).toBeLessThanOrEqual(3);
    expect(starts.length).toBeGreaterThanOrEqual(2);
  });

  it.each([0, 40, 100, 250, 600, 950])('the end %i ms after two hits: four white flashes, none blue, three in any 1.1 s at most', (later) => {
    const { hit, end, pass, starts, worst } = setUp();
    hit();
    pass(300);
    hit();
    pass(later);
    const before = starts.length;
    end();
    pass(100);
    hit(); // Of a torpedo in the same step
    pass(4000);
    expect(starts.slice(before).map(({ what }) => what)).toEqual(Array(4).fill('final'));
    expect(worst()).toBeLessThanOrEqual(3);
  });

  it('the final flash alone keeps the same distance, and never has to wait', () => {
    const { end, pass, starts, worst } = setUp();
    end();
    pass(3000);
    expect(starts).toHaveLength(4);
    expect(worst()).toBeLessThanOrEqual(3);
    const gaps = starts.slice(1).map(({ ms }, i) => ms - starts[i].ms);
    expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThanOrEqual(5);
  });

  it('hits behind the open map or without shields use nothing up', () => {
    const { hud, hit, pass, starts } = setUp();
    hud.hide();
    for (let i = 0; i < 3; i++) {
      hit();
      pass(300);
    }
    hud.show();
    hud.setShields(false);
    hit();
    hud.setShields(true);
    expect(starts).toEqual([]);
    hit();
    pass(400);
    expect(starts).toHaveLength(2);
  });

  it('a flash that the map covers is over when the map closes', () => {
    const { hud, hit, pass, starts, shieldIsLit } = setUp();
    hit();
    hud.hide();
    expect(shieldIsLit()).toBe(false);
    pass(20);
    hud.show();
    pass(1000);
    expect(starts).toHaveLength(1);
  });

  it('the end takes a shield flash away at once', () => {
    const { hit, end, shieldIsLit } = setUp();
    hit();
    expect(shieldIsLit()).toBe(true);
    end();
    expect(shieldIsLit()).toBe(false);
  });

  it('with less motion a hit is one soft change', () => {
    const { hit, pass, starts, tint } = setUp(true);
    hit();
    expect(tint().transition).toMatch(/^background-color 0\.\ds/);
    pass(2000);
    expect(starts).toHaveLength(1);
  });

  it('leaves no timers behind', () => {
    const { hit, end, hud, final } = setUp();
    hit();
    expect(vi.getTimerCount()).toBe(1);
    hud.dispose();
    end();
    final.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
