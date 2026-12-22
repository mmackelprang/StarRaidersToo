import { expect, it } from 'vitest';
import { markdown } from '../../uat/lib/report.mjs';

const journey = (name, repeatedTaps) => ({ name, seed: 7, status: 'pass', seconds: 1, checks: [], screenshots: [], repeatedTaps });
const report = journeys => markdown({ date: 'today', filters: {}, seconds: 2, journeys });

it('says how many taps of which journey the browser lost', () => {
  const text = report([journey('touch', 0), journey('touch-screens', 2)]);
  expect(text).toContain('| Journey | Seed | Result | Time | Repeated taps |');
  expect(text).toMatch(/\| touch \|.*\| 0 \|/);
  expect(text).toMatch(/\| touch-screens \|.*\| 2 \|/);
  expect(text).toContain('2 taps were repeated');
});

it('and says nothing more when there was none', () => {
  expect(report([journey('touch', 0)])).not.toContain('were repeated');
});
