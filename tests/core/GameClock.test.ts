import { describe, it, expect } from 'vitest';
import { GameClock } from '@/core/GameClock';

/** A clock, and a player that feeds it frames of a 60 Hz display */
function setUp() {
  const clock = new GameClock();
  let steps = 0;
  const onStep = () => { steps += 1; };
  return {
    clock,
    steps: () => steps,
    feed: (frames: number, seconds: number) => {
      for (let i = 0; i < frames; i++) clock.advance(seconds, onStep);
    },
    play: (seconds: number) => {
      for (let i = 0; i < Math.round(seconds * 60); i++) clock.advance(1 / 60, onStep);
    },
  };
}

describe('Steps', () => {
  it.each([[120, 1 / 120], [60, 1 / 60], [30, 1 / 30], [144, 1 / 144], [75, 1 / 75], [1000, 0.001]])(
    '%i frames of %f s make 60', (frames, seconds) => {
      const { clock, steps, feed } = setUp();
      feed(frames, seconds);
      expect(steps()).toBe(60);
      expect(clock.steps).toBe(60);
    });

  it('stay right over an hour at 120 Hz', () => {
    const { steps, feed } = setUp();
    feed(120 * 3600, 1 / 120);
    expect(steps()).toBe(60 * 3600);
  });

  it('are 5 at most, and the rest of a long gap is dropped', () => {
    const { steps, feed } = setUp();
    feed(1, 300);
    expect(steps()).toBe(5);
    feed(1, 1 / 60);
    expect(steps()).toBe(6);
  });
});

describe('Pause', () => {
  it('stops steps and timers, and the time that passed does not come back', () => {
    const { clock, steps, play } = setUp();
    const fired: string[] = [];
    clock.after(1, () => fired.push('one'));
    play(0.5);
    clock.paused = true;
    play(10);
    expect(steps()).toBe(30);
    expect(fired).toEqual([]);
    clock.paused = false;
    play(0.4);
    expect(fired).toEqual([]);
    play(0.1);
    expect(fired).toEqual(['one']);
  });
});

describe('Timers', () => {
  it('fire once, after their time, in the order they are due', () => {
    const { clock, play } = setUp();
    const fired: string[] = [];
    clock.after(2, () => fired.push('two'));
    clock.after(1, () => fired.push('one'));
    clock.after(1, () => fired.push('one again'));
    play(59 / 60);
    expect(fired).toEqual([]);
    play(1 / 60);
    expect(fired).toEqual(['one', 'one again']);
    play(5);
    expect(fired).toEqual(['one', 'one again', 'two']);
  });

  it('can start another, which counts from then', () => {
    const { clock, steps, play } = setUp();
    let at = 0;
    clock.after(6, () => clock.after(1, () => { at = steps(); }));
    play(10);
    expect(at).toBe(420);
  });

  it('of the sector end with it, others do not', () => {
    const { clock, play } = setUp();
    const fired: string[] = [];
    clock.after(8, () => fired.push('sector'), 'sector');
    clock.after(8, () => fired.push('game'), 'game');
    clock.after(8, () => fired.push('default'));
    play(4);
    clock.cancelSector();
    play(10);
    expect(fired).toEqual(['game', 'default']);
  });

  it('of the sector do not fire if one that is due in the same step ends the sector', () => {
    const { clock, play } = setUp();
    const fired: string[] = [];
    clock.after(1, () => clock.cancelSector());
    clock.after(1, () => fired.push('late'), 'sector');
    play(2);
    expect(fired).toEqual([]);
  });
});
