import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { preloadAllAudio } from '@/audio/AudioPreloader';
import { FakeAudioContext, soundServer } from '../helpers/audio';

beforeEach(() => {
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', vi.fn(soundServer(['missing'])));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('Loading a sound', () => {
  it('needs no sound card before the first click, because the browser would complain', async () => {
    const audio = new AudioManager();
    const loading = audio.loadSound('beep', 'audio/beep.mp3');
    await new Promise((resolve) => setTimeout(resolve));
    expect(fetch).toHaveBeenCalledOnce();
    expect(FakeAudioContext.all).toEqual([]);
    audio.getContext();
    expect(await loading).toMatchObject({ name: 'beep' });
    expect(audio.hasSound('beep')).toBe(true);
  });

  it('happens once, however many ask for it', async () => {
    const audio = new AudioManager();
    audio.getContext();
    await Promise.all([audio.loadSound('beep', 'audio/beep.mp3'), audio.loadSound('beep', 'audio/beep.mp3')]);
    await audio.loadSound('beep', 'audio/beep.mp3');
    expect(fetch).toHaveBeenCalledOnce();
    expect(await audio.whenLoaded('beep')).toMatchObject({ name: 'beep' });
  });

  it('that is missing or broken gives silence, no error, and another try with the next game', async () => {
    const audio = new AudioManager();
    audio.getContext();
    expect(await audio.loadSound('missing', 'audio/missing.mp3')).toBeNull();
    expect(audio.playSound('missing')).toBeNull();
    expect(await audio.whenLoaded('missing')).toBeNull();
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    expect(await audio.loadSound('missing', 'audio/missing.mp3')).toBeNull();
    vi.stubGlobal('fetch', soundServer());
    expect(await audio.loadSound('missing', 'audio/missing.mp3')).toMatchObject({ name: 'missing' });
  });

  it('nobody asked for never comes', async () => {
    expect(await new AudioManager().whenLoaded('beep')).toBeNull();
  });

  it('works for all of them without a connection', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    const audio = new AudioManager();
    await expect(preloadAllAudio(audio)).resolves.toBeUndefined();
  });
});

describe('Muting', () => {
  it('turns everything off and on again, also before the first sound', () => {
    const audio = new AudioManager();
    audio.muted = true;
    expect(audio.getMasterGain().gain.value).toBe(0);
    audio.muted = false;
    expect(audio.getMasterGain().gain.value).toBe(1);
  });
});

describe('Pause', () => {
  it('stands still, whatever wants to play, until it goes on', () => {
    const audio = new AudioManager();
    const context = audio.getContext();
    audio.paused = true;
    expect(context.state).toBe('suspended');
    audio.getMasterGain();
    audio.playOneShot('beep');
    expect(context.state).toBe('suspended');
    audio.paused = false;
    expect(context.state).toBe('running');
  });

  it('before the first sound holds that back too', () => {
    const audio = new AudioManager();
    audio.paused = true;
    expect(audio.getContext().state).toBe('suspended');
  });

  it('wakes a sound that the browser holds until the first click', async () => {
    const audio = new AudioManager();
    await audio.getContext().suspend();
    expect(audio.getContext().state).toBe('running');
  });
});

describe('A hidden tab', () => {
  it('is silent, and goes on afterwards', () => {
    const audio = new AudioManager();
    const context = audio.getContext();
    audio.hidden = true;
    expect(context.state).toBe('suspended');
    audio.getContext();
    expect(context.state).toBe('suspended');
    audio.hidden = false;
    expect(context.state).toBe('running');
  });

  it('and a pause: sound comes back only when both are over', () => {
    const audio = new AudioManager();
    const context = audio.getContext();
    audio.hidden = true;
    audio.paused = true;
    audio.hidden = false;
    expect(context.state).toBe('suspended');
    audio.paused = false;
    expect(context.state).toBe('running');
    audio.paused = true;
    audio.hidden = true;
    audio.paused = false;
    expect(context.state).toBe('suspended');
    audio.hidden = false;
    expect(context.state).toBe('running');
  });

  it('that loads its first sound stays silent', () => {
    const audio = new AudioManager();
    audio.hidden = true;
    expect(audio.getContext().state).toBe('suspended');
  });
});
