import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { EFFECTS, loadAudio, preloadAudio } from '@/audio/AudioPreloader';
import { PATIENCE } from '@/core/Loading';
import { FakeAudioContext, soundServer } from '../helpers/audio';

/** A server that never answers for some files */
const silentFor = (...names: string[]) => async (url: string) => {
  if (names.some((name) => url.endsWith(`/${name}.mp3`))) return new Promise(() => {});
  return soundServer()(url);
};
const seconds = (count: number) => vi.advanceTimersByTimeAsync(count * 1000);

let audio: AudioManager;
beforeEach(() => {
  vi.useFakeTimers();
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', vi.fn(soundServer(['beep'])));
  audio = new AudioManager();
  audio.getContext();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('preloadAudio()', () => {
  it('names a file that fails, and does not reject', async () => {
    expect(await preloadAudio(audio, ['alert', 'beep', 'death'])).toEqual(['beep']);
    expect(audio.hasSound('death')).toBe(true);
  });

  it('names all of them without a connection', async () => {
    vi.stubGlobal('fetch', async () => { throw new TypeError('Failed to fetch'); });
    expect(await preloadAudio(audio, EFFECTS)).toEqual([...EFFECTS]);
  });

  it('counts every file, also one that fails, up to the total', async () => {
    const progress: number[][] = [];
    await preloadAudio(audio, ['alert', 'beep', 'death'], (...now) => { progress.push(now); });
    expect(progress).toEqual([[0, 3], [1, 3], [2, 3], [3, 3]]);
  });

  it('counts from the start what is there already', async () => {
    await audio.loadSound('alert', 'audio/alert.mp3');
    const progress: number[][] = [];
    await preloadAudio(audio, ['alert', 'death'], (...now) => { progress.push(now); });
    expect(progress).toEqual([[1, 2], [2, 2]]);
  });

  it('gives up a file that never answers, and names it', async () => {
    vi.stubGlobal('fetch', silentFor('beep'));
    const progress = vi.fn();
    const result = vi.fn();
    void preloadAudio(audio, ['alert', 'beep'], progress).then(result);
    await seconds(PATIENCE - 0.1);
    expect(progress).toHaveBeenLastCalledWith(1, 2);
    expect(result).not.toHaveBeenCalled();
    await seconds(0.2);
    expect(result).toHaveBeenCalledExactlyOnceWith(['beep']);
    expect(progress).toHaveBeenLastCalledWith(2, 2);
  });

  it('is patient with a slow connection, as long as files arrive', async () => {
    const names = ['one', 'two', 'three', 'four'];
    vi.stubGlobal('fetch', async (url: string) => {
      const place = names.findIndex((name) => url.endsWith(`/${name}.mp3`)) + 1;
      await new Promise((resolve) => setTimeout(resolve, place * (PATIENCE - 1) * 1000));
      return soundServer()(url);
    });
    const result = vi.fn();
    void preloadAudio(audio, names).then(result);
    await seconds(names.length * PATIENCE);
    expect(result).toHaveBeenCalledExactlyOnceWith([]);
  });

  it('a file that comes after all is heard from then on', async () => {
    let answer!: () => void;
    const late = new Promise<void>((resolve) => { answer = resolve; });
    vi.stubGlobal('fetch', async (url: string) => { await late; return soundServer()(url); });
    void preloadAudio(audio, ['beep']);
    await seconds(PATIENCE + 1);
    answer();
    await seconds(0);
    expect(audio.hasSound('beep')).toBe(true);
  });

  it('waits a second time neither for what is there nor for what failed or never answered', async () => {
    const server = vi.fn(async (url: string) => (url.includes('alert') ? soundServer(['alert'])(url) : silentFor('beep')(url)));
    vi.stubGlobal('fetch', server);
    void preloadAudio(audio, ['alert', 'beep', 'death']);
    await seconds(PATIENCE + 1);
    server.mockClear();
    const progress = vi.fn();
    const result = vi.fn();
    void preloadAudio(audio, ['alert', 'beep', 'death'], progress).then(result);
    await seconds(0);
    expect(result).toHaveBeenCalledExactlyOnceWith(['alert', 'beep']);
    expect(progress.mock.calls).toEqual([[3, 3]]);
    expect(server.mock.calls).toEqual([['audio/alert.mp3']]); // Another try, for which nobody waits
  });
});

describe('loadAudio()', () => {
  it('names what failed, however long it takes', async () => {
    vi.stubGlobal('fetch', async (url: string) => {
      await new Promise((resolve) => setTimeout(resolve, 10 * PATIENCE * 1000));
      return soundServer(['beep'])(url);
    });
    const result = vi.fn();
    void loadAudio(audio, ['alert', 'beep']).then(result);
    await seconds(9 * PATIENCE);
    expect(result).not.toHaveBeenCalled();
    await seconds(PATIENCE + 1);
    expect(result).toHaveBeenCalledExactlyOnceWith(['beep']);
  });
});
