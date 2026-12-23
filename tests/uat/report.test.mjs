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

it('lists the warnings of WebGL, and has no such section without any', () => {
  const warned = { ...journey('kill', 0), webGlWarnings: [{ text: 'GPU stall | slow', count: 3 }] };
  expect(report([warned])).toContain('| kill | GPU stall \\| slow | 3 |');
  expect(report([journey('kill', 0)])).not.toContain('WebGL');
});

it('says of a crash of the browser that it was not the game', () => {
  const text = report([{ ...journey('kill', 0), status: 'not run', browserFailed: true, error: 'The browser crashed: Target closed' }]);
  expect(text).toMatch(/## The browser crashed or gave no page: run these again\n\n### kill\n\n```\nThe browser crashed: Target closed\n```/);
  expect(text).not.toContain('Stopped early');
  expect(text).not.toContain('Page could not be loaded');
});
