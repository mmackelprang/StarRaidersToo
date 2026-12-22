import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AudioManager } from '@/audio/AudioManager';
import { AlertSystem, HIGH_TONE, LOW_TONE, MAX_ALARM_REPEATS } from '@/ui/AlertSystem';
import { FakeElement, stubBrowser } from '../helpers/dom';

describe('Alert system constants', () => {
  it('high tone is 486 Hz (matches iOS HUD.swift line 18)', () => {
    expect(HIGH_TONE).toBe(486);
  });

  it('low tone is 334 Hz (matches iOS HUD.swift line 19)', () => {
    expect(LOW_TONE).toBe(334);
  });

  it('alarm repeats 7 times (matches iOS HUD.swift line 76)', () => {
    expect(MAX_ALARM_REPEATS).toBe(7);
  });
});

describe('An alert', () => {
  beforeEach(() => { stubBrowser(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  function setUp() {
    const parent = new FakeElement();
    const oscillators: { frequency: { value: number }; playing: boolean }[] = [];
    const context = {
      createGain: () => ({ gain: { value: 0 }, connect: () => {}, disconnect: () => {} }),
      createOscillator: () => {
        const oscillator = {
          frequency: { value: 0 },
          playing: false,
          connect: () => {},
          disconnect: () => {},
          start: () => { oscillator.playing = true; },
          stop: () => { oscillator.playing = false; },
        };
        oscillators.push(oscillator);
        return oscillator;
      },
    };
    const audio = { getContext: () => context, getMasterGain: () => ({}) };
    const alerts = new AlertSystem(parent.asHtml(), audio as unknown as AudioManager);
    const text = parent.all().find((e) => e.tag === 'span')!;
    return {
      alerts,
      play: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) alerts.update(); },
      shown: () => (text.style.visibility === 'hidden' ? '' : text.textContent),
      /** The frequency that sounds, or 0 */
      tone: () => {
        const playing = oscillators.filter((o) => o.playing);
        expect(playing.length).toBeLessThanOrEqual(1);
        return playing[0]?.frequency.value ?? 0;
      },
    };
  }

  it('blinks every second, and its tone alternates 7 times', () => {
    const { alerts, play, shown, tone } = setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    const texts: string[] = [];
    const tones: number[] = [];
    for (let second = 0; second < 9; second++) {
      texts.push(shown());
      tones.push(tone());
      play(1);
    }
    expect(texts).toEqual(Array.from({ length: 9 }, (_, i) => (i % 2 === 0 ? 'SHIELD FAILURE!' : '')));
    expect(tones).toEqual([486, 334, 486, 334, 486, 334, 486, 0, 0]);
  });

  it('stands still while no step is played, for it is paused then', () => {
    vi.useFakeTimers();
    const { alerts, shown, tone } = setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    vi.advanceTimersByTime(60_000);
    expect([shown(), tone()]).toEqual(['SHIELD FAILURE!', 486]);
    vi.useRealTimers();
  });

  it('starts anew for a second one, and ends when told', () => {
    const { alerts, play, shown, tone } = setUp();
    alerts.activateAlert('one');
    play(1.5);
    alerts.activateAlert('two');
    expect([shown(), tone()]).toEqual(['two', 486]);
    play(0.9);
    expect([shown(), tone()]).toEqual(['two', 486]);
    alerts.deactivateAlert();
    play(3);
    expect([shown(), tone()]).toEqual(['', 0]);
    alerts.setStatusText('status');
    expect(shown()).toBe('status');
  });
});
