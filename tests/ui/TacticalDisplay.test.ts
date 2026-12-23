import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TacticalDisplay } from '@/ui/TacticalDisplay';
import { FakeElement, stubBrowser } from '../helpers/dom';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

type Values = Parameters<TacticalDisplay['update']>[0];
const QUIET: Values = {
  heading: { theta: 0, phi: 0 }, shieldsUp: false, shieldStrength: 100, energy: 10000, enemyCount: 0, targetDistance: null,
};

function lines(values: Partial<Values>): string[] {
  const parent = new FakeElement();
  new TacticalDisplay(parent.asHtml()).update({ ...QUIET, ...values });
  return parent.children[0].children.map((line) => line.textContent);
}

it('has the words of iOS', () => {
  expect(lines({})).toEqual([
    '\u0398: 0.0', '\u0278: 0.0', 'Shields: DOWN', 'Energy: 10000', 'Enemies In Sector: 0', 'NO ENEMY TARGETS',
  ]);
  expect(lines({ heading: { theta: 13.754, phi: 346.25 }, shieldsUp: true, shieldStrength: 85, enemyCount: 2, targetDistance: 49.6 })).toEqual([
    '\u0398: 13.75', '\u0278: 346.25', 'Shields: 85%', 'Energy: 10000', 'Enemies In Sector: 2', 'DISTANCE TO TARGET - 50',
  ]);
});

it('shows no less than 0 energy', () => {
  expect(lines({ energy: -4 })).toContain('Energy: 0');
});

it('never shows 360: a heading just below it is 0', () => {
  expect(lines({ heading: { theta: 359.9999999, phi: 359.99 } }).slice(0, 2)).toEqual(['\u0398: 0.0', '\u0278: 359.99']);
});
