import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CREDIT_CYCLE_INTERVAL, CreditsDisplay } from '@/ui/CreditsDisplay';
import { FakeElement } from '../helpers/dom';
import { stubPage } from '../helpers/game';

beforeEach(() => { stubPage(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('the credits take turns, and begin again after the last', async () => {
  const page = new FakeElement();
  const credits = new CreditsDisplay(page.asHtml());
  credits.start();
  await vi.advanceTimersByTimeAsync(3000);
  const seen: string[] = [];
  for (let i = 0; i < 8; i++) {
    seen.push(page.all().find((e) => e.className === 'credits')!.textContent);
    await vi.advanceTimersByTimeAsync(CREDIT_CYCLE_INTERVAL * 1000);
  }
  credits.dispose();
  expect(seen).toEqual([
    'based on STAR RAIDERS by Doug Neubauer',
    'Music by Neon Insect',
    'Special thanks to Lorenz Wiest',
    'iOS Version Programmed and designed by Jeff Glasse',
    'Typescript port by Mark Mackelprang',
    'With many thanks to Aimee for her infinite patience',
    'Copyright 2023 Nine Industries. All Rights Reserved.',
    'based on STAR RAIDERS by Doug Neubauer',
  ]);
});

it.each([0.5, 3])('stopped after %s seconds, nothing of them comes later', async (seconds) => {
  const page = new FakeElement();
  const credits = new CreditsDisplay(page.asHtml());
  credits.start();
  await vi.advanceTimersByTimeAsync(seconds * 1000);
  credits.stop();
  expect(vi.getTimerCount()).toBe(0);
});
