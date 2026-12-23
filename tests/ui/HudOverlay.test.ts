import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { FlashLimit } from '@/ui/FlashLimit';
import { HudOverlay } from '@/ui/HudOverlay';

/** As much of an element as HudOverlay needs. The tests run without a browser */
class FakeElement {
  style: Record<string, string> = {};
  className = '';
  textContent = '';
  children: FakeElement[] = [];
  appendChild(child: FakeElement): void {
    this.children.push(child);
  }
  remove(): void {}
}

const BASE = 0.14;
const FLASH = 0.6;

function setUp() {
  const parent = new FakeElement();
  const hud = new HudOverlay(parent as unknown as HTMLElement, new FlashLimit());
  const tint = parent.children.find((child) => child.className === 'shield-tint')!;
  const alpha = () => Number(/^rgba\(.*, ([\d.]+)\)$/.exec(tint.style.background)![1]);
  return {
    hud,
    parent,
    alpha,
    visible: () => tint.style.display !== 'none',
    /** The alpha at every change, with the time since the previous one */
    record(milliseconds: number) {
      const changes: { alpha: number; after: number }[] = [];
      let last = alpha();
      let since = 0;
      for (let t = 0; t < milliseconds; t++) {
        vi.advanceTimersByTime(1);
        since += 1;
        if (alpha() !== last) {
          last = alpha();
          changes.push({ alpha: last, after: since });
          since = 0;
        }
      }
      return changes;
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) });
  vi.stubGlobal('document', { createElement: () => new FakeElement() });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('shows no less than 0 energy and shields, as 100 is no multiple of 15', () => {
  const { hud, parent } = setUp();
  hud.update(-4, -5, 3, 64, 68, false);
  const line = parent.children.find((child) => child.className === 'hud-overlay')!.children.map(({ textContent }) => textContent);
  expect(line.slice(0, 2)).toEqual(['E:0', 'S:0']);
});

describe('Shield tint', () => {
  it('is there only while the shields are up', () => {
    const { hud, alpha, visible } = setUp();
    expect(visible()).toBe(false);
    hud.setShields(true);
    expect(visible()).toBe(true);
    expect(alpha()).toBe(BASE);
    hud.setShields(false);
    expect(visible()).toBe(false);
  });

  it.each([true, false])('follows the shields when the map closes: up %s', (up) => {
    const { hud, visible } = setUp();
    hud.setShields(!up);
    hud.hide();
    hud.setShields(up); // The game goes on behind the map
    expect(visible()).toBe(false);
    hud.show();
    expect(visible()).toBe(up);
  });
});

describe('Behind the object viewer', () => {
  /** For each part of the HUD, whether it can be seen */
  const seen = (parent: FakeElement) => parent.children.map(({ style }) => (style.display ?? '') !== 'none');

  it.each([[true, true], [true, false], [false, true], [false, false]])(
    'it is gone, and then as before: shields up %s, map open %s', (up, mapIsOpen) => {
      const { hud, parent } = setUp();
      hud.setShields(up);
      if (mapIsOpen) hud.hide();
      const before = seen(parent);
      hud.covered = true;
      hud.setShields(up); // The game loop goes on
      expect(seen(parent)).not.toContain(true);
      hud.covered = false;
      expect(seen(parent)).toEqual(before);
    });
});

describe('Shield flash', () => {
  it('flashes twice, 50 to 100 ms each, and ends in the normal tint', () => {
    const { hud, alpha, record } = setUp();
    hud.setShields(true);
    hud.shieldFlash();
    expect(alpha()).toBe(FLASH);
    const changes = record(1000);
    expect(changes.map((change) => change.alpha)).toEqual([BASE, FLASH, BASE]);
    for (const { after } of changes) {
      expect(after).toBeGreaterThanOrEqual(50);
      expect(after).toBeLessThanOrEqual(101);
    }
  });

  it('leaves nothing behind if the shields fail meanwhile', () => {
    const { hud, alpha, visible } = setUp();
    hud.setShields(true);
    hud.shieldFlash();
    hud.setShields(false);
    vi.advanceTimersByTime(1000);
    expect(visible()).toBe(false);
    hud.setShields(true);
    expect(alpha()).toBe(BASE);
  });

  it('starts again at a second hit instead of running twice', () => {
    const { hud, record } = setUp();
    hud.setShields(true);
    hud.shieldFlash();
    vi.advanceTimersByTime(30);
    hud.shieldFlash();
    expect(vi.getTimerCount()).toBe(1);
    expect(record(1000).map((change) => change.alpha)).toEqual([BASE, FLASH, BASE]);
  });

  it('stops with the HUD', () => {
    const { hud } = setUp();
    hud.setShields(true);
    hud.shieldFlash();
    expect(vi.getTimerCount()).toBe(1);
    hud.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
