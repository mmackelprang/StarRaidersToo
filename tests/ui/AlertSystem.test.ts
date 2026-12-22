import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { AlertSystem } from '@/ui/AlertSystem';
import { FakeAudioContext } from '../helpers/audio';
import { FakeElement } from '../helpers/dom';
import { stubPage } from '../helpers/game';

describe('An alert', () => {
  beforeEach(() => { stubPage(); });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function setUp() {
    const parent = new FakeElement();
    const audio = new AudioManager();
    audio.getContext();
    await audio.loadSound('alert', 'audio/alert.mp3');
    const voice = { speaks: false };
    const alerts = new AlertSystem(parent.asHtml(), audio, () => voice.speaks);
    const text = parent.all().find((e) => e.tag === 'span')!;
    return {
      alerts,
      voice,
      /** Seconds of the game, and as many of the sound */
      play: (seconds: number) => {
        for (let i = 0; i < Math.round(seconds * 60); i++) {
          alerts.update();
          vi.advanceTimersByTime(1000 / 60);
        }
      },
      shown: () => (text.style.visibility === 'hidden' ? '' : text.textContent),
      sounds: () => FakeAudioContext.started.length,
    };
  }

  it('blinks every second, and sounds each time the text comes back, until told to end', async () => {
    const { alerts, play, shown, sounds } = await setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    const seen: [string, number][] = [];
    for (let second = 0; second < 20; second++) {
      seen.push([shown(), sounds()]);
      play(1);
    }
    expect(seen).toEqual(Array.from({ length: 20 }, (_, i) => [i % 2 === 0 ? 'SHIELD FAILURE!' : '', Math.floor(i / 2)]));
    expect(FakeAudioContext.gainOf('alert')).toBe(0.5);
    expect(new Set(FakeAudioContext.started)).toEqual(new Set(['alert']));
    alerts.deactivateAlert();
    const before = sounds();
    play(5);
    expect([shown(), sounds()]).toEqual(['', before]);
  });

  it('is quieter while the voice speaks, so that it can be understood', async () => {
    const { alerts, voice, play } = await setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    voice.speaks = true;
    play(2);
    expect(FakeAudioContext.gainOf('alert')).toBeCloseTo(0.15);
    voice.speaks = false;
    play(2);
    expect(FakeAudioContext.gainOf('alert')).toBe(0.5);
  });

  it('cuts its sound short when it ends', async () => {
    const { alerts, play } = await setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    play(2.1);
    expect(FakeAudioContext.running()).toEqual(['alert']);
    alerts.deactivateAlert();
    expect(FakeAudioContext.running()).toEqual([]);
  });

  it('stands still while no step is played, for it is paused then', async () => {
    const { alerts, shown, sounds } = await setUp();
    alerts.activateAlert('SHIELD FAILURE!');
    vi.advanceTimersByTime(60_000);
    expect([shown(), sounds()]).toEqual(['SHIELD FAILURE!', 0]);
  });

  it('starts anew for a second one', async () => {
    const { alerts, play, shown, sounds } = await setUp();
    alerts.activateAlert('one');
    play(1.5);
    alerts.activateAlert('two');
    expect(shown()).toBe('two');
    play(0.9);
    expect(shown()).toBe('two');
    play(1);
    expect([shown(), sounds()]).toEqual(['', 0]);
    alerts.deactivateAlert();
    alerts.setStatusText('status');
    expect(shown()).toBe('status');
  });
});
