import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { MusicPlayer } from '@/audio/MusicPlayer';
import { FakeAudioContext, soundServer } from '../helpers/audio';

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('Music', () => {
  let audio: AudioManager;
  let music: MusicPlayer;

  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudioContext.reset();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', soundServer(['zylonHope']));
    audio = new AudioManager();
    music = new MusicPlayer(audio);
    void audio.loadSound('dreadnaught', 'audio/dreadnaught.mp3');
  });
  afterEach(() => {
    music.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('waits until the browser allows sound and the file is there', async () => {
    music.play('dreadnaught');
    await settle();
    expect(FakeAudioContext.started).toEqual([]);
    audio.getContext();
    await settle();
    expect(FakeAudioContext.started).toEqual(['dreadnaught']);
    expect(FakeAudioContext.gainOf('dreadnaught')).toBe(1);
  });

  it('fades over the time asked for, and then stops', async () => {
    audio.getContext();
    music.play('dreadnaught');
    await settle();
    music.fadeOut(0.8);
    await vi.advanceTimersByTimeAsync(400);
    expect(FakeAudioContext.gainOf('dreadnaught')).toBeCloseTo(0.5, 1);
    expect(FakeAudioContext.running()).toEqual(['dreadnaught']);
    await vi.advanceTimersByTimeAsync(400);
    expect(FakeAudioContext.running()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('that was given up before it could start stays silent', async () => {
    music.play('dreadnaught');
    music.fadeOut();
    audio.getContext();
    await vi.advanceTimersByTimeAsync(5000);
    expect(FakeAudioContext.started).toEqual([]);
  });

  it('asked for twice plays once, and again after a fade', async () => {
    audio.getContext();
    music.play('dreadnaught');
    music.play('dreadnaught');
    await settle();
    music.play('dreadnaught');
    await settle();
    expect(FakeAudioContext.started).toEqual(['dreadnaught']);
    music.fadeOut(0.8);
    music.play('dreadnaught');
    await vi.advanceTimersByTimeAsync(900);
    expect(FakeAudioContext.started).toEqual(['dreadnaught', 'dreadnaught']);
    expect(FakeAudioContext.gainOf('dreadnaught')).toBe(1);
  });

  it('without its file is silence, not an error', async () => {
    audio.getContext();
    void audio.loadSound('zylonHope', 'audio/zylonHope.mp3');
    music.play('zylonHope');
    await settle();
    music.fadeOut();
    expect(FakeAudioContext.started).toEqual([]);
  });

  it('dispose() ends it at once, with its timer', async () => {
    audio.getContext();
    music.play('dreadnaught');
    await settle();
    music.fadeOut();
    music.dispose();
    expect(FakeAudioContext.running()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});
