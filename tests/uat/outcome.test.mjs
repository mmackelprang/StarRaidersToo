import { describe, expect, it } from 'vitest';
import { BrowserFailed, errorsOfTheGame, exitCode, isFromDevServer, judge, PageNotLoaded } from '../../uat/lib/outcome.mjs';

const pass = label => ({ label, status: 'pass' });
const fail = label => ({ label, status: 'fail' });
const unchecked = (label, because) => ({ label, status: 'not checked', because });

describe('judging a journey', () => {
  it('passes only when every check passed', () => {
    expect(judge([pass('a'), pass('b')]).status).toBe('pass');
    expect(judge([pass('a'), fail('b')]).status).toBe('fail');
  });

  it('never passes when nothing was checked', () => {
    expect(judge([]).status).toBe('not checked');
    expect(judge([pass('a'), unchecked('b', 'no gamepad')]).status).toBe('not checked');
  });

  it('reports a crash, even when the checks before it passed or were known to fail', () => {
    expect(judge([pass('a')], {}, new Error('boom')).status).toBe('error');
    expect(judge([fail('a')], { a: 'bug' }, new Error('boom')).status).toBe('error');
  });

  it('accepts a known failure, and the checks it blocks', () => {
    const known = { a: 'bug' };
    expect(judge([fail('a'), pass('b')], known).status).toBe('known failure');
    expect(judge([fail('a'), unchecked('b', 'a')], known).status).toBe('known failure');
  });

  it('does not let a known failure hide anything else', () => {
    const known = { a: 'bug' };
    expect(judge([fail('a'), fail('b')], known).status).toBe('fail');
    expect(judge([fail('a'), unchecked('b', 'something else')], known).status).toBe('not checked');
  });

  it('asks for a known failure to be removed once it passes', () => {
    expect(judge([pass('a')], { a: 'bug' }).status).toBe('unexpected pass');
  });

  it('notices a known failure that no longer matches any check', () => {
    const result = judge([pass('b')], { a: 'bug' });
    expect(result.status).toBe('not checked');
    expect(result.checks.find(c => c.label === 'a')).toMatchObject({ status: 'not checked' });
  });

  it('did not run without its page, whatever was to be checked or passed before', () => {
    const gone = new PageNotLoaded('net::ERR_CONNECTION_FAILED');
    expect(judge([], {}, gone).status).toBe('not run');
    expect(judge([], { a: 'bug' }, gone)).toEqual({ status: 'not run', checks: [] });
    expect(judge([pass('a')], {}, gone).status).toBe('not run');
    expect(judge([fail('a')], { a: 'bug' }, gone).status).toBe('not run');
  });

  it('still reports what failed before a page could not be loaded again', () => {
    expect(judge([fail('a')], {}, new PageNotLoaded('net::ERR_CONNECTION_FAILED')).status).toBe('fail');
  });
});

it('does not blame the game for what a missing connection made the page report', () => {
  const reported = ['Failed to load resource: net::ERR_CONNECTION_REFUSED', 'Failed to fetch dynamically imported module: http://127.0.0.1:1/x.ts', 'x is undefined'];
  expect(errorsOfTheGame(reported, new PageNotLoaded('net::ERR_CONNECTION_REFUSED'))).toEqual(['x is undefined']);
  expect(errorsOfTheGame(reported, null)).toEqual(reported);
  expect(errorsOfTheGame(reported, new Error('boom'))).toEqual(reported);
});

describe('the exit code', () => {
  it('is 0 only for passes and known failures, and 2 when nothing ran', () => {
    expect(exitCode(['pass', 'known failure'])).toBe(0);
    for (const bad of ['fail', 'error', 'not checked', 'unexpected pass']) {
      expect(exitCode(['pass', bad])).toBe(1);
    }
    expect(exitCode([])).toBe(2);
  });

  it('is 2 when a journey did not run, unless another one needs attention', () => {
    expect(exitCode(['pass', 'not run', 'known failure'])).toBe(2);
    for (const bad of ['fail', 'error', 'not checked', 'unexpected pass']) {
      expect(exitCode(['not run', bad])).toBe(1);
    }
  });
});

it('a crash of the browser is no verdict on the game, but what failed before it still counts', () => {
  const crash = new BrowserFailed('Target closed');
  expect(judge([], {}, crash).status).toBe('not run');
  expect(judge([fail('a')], {}, crash).status).toBe('fail');
  expect(exitCode(['pass', 'fail', 'not run'], true)).toBe(2);
  expect(exitCode(['pass'], true)).toBe(2);
});

it("tells Vite's own connection errors from errors of the game", () => {
  expect(isFromDevServer("WebSocket connection to 'ws://127.0.0.1:63872/?token=fzYw' failed: Error in connection establishment")).toBe(true);
  expect(isFromDevServer('[vite] failed to connect to websocket.\nyour current setup:')).toBe(true);
  expect(isFromDevServer('[vite] Internal Server Error\nUnexpected token')).toBe(false);
  expect(isFromDevServer('Uncaught TypeError: x is undefined')).toBe(false);
});
