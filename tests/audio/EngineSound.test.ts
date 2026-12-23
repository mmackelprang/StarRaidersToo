import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { EngineSound } from '@/audio/EngineSound';
import { FakeAudioContext, soundServer } from '../helpers/audio';
import { stubPage } from '../helpers/game';

const hum = () => FakeAudioContext.gainOf('ship_hum')!;
const pass = (seconds: number) => vi.advanceTimersByTime(seconds * 1000);

describe.each([
  ['gain.value follows a fade', false, false],
  ['gain.value does not follow a fade', true, false],
  ['there is cancelAndHoldAtTime()', true, true],
])('The hum, where %s', (_, hidesFades, canHold) => {
  let engine: EngineSound;

  beforeEach(async () => {
    stubPage();
    Object.assign(FakeAudioContext, { hidesFades, canHold });
    const audio = new AudioManager();
    audio.getContext();
    await audio.loadSound('ship_hum', 'audio/ship_hum.mp3');
    engine = new EngineSound(audio);
    engine.start();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('comes back from silence without a jump', () => {
    engine.setSpeed(0);
    pass(3);
    expect(hum()).toBe(0);
    engine.setSpeed(4);
    expect(hum()).toBeCloseTo(0);
    pass(0.5);
    expect(hum()).toBeCloseTo(0.5);
    pass(0.5);
    expect(hum()).toBe(1);
  });

  it('turns round in the middle of a fade, from where it is', () => {
    engine.setSpeed(0);
    pass(0.75);
    engine.setSpeed(4);
    expect(hum()).toBeCloseTo(0.25);
    pass(0.5);
    expect(hum()).toBeCloseTo(0.625);
    engine.setSpeed(0);
    expect(hum()).toBeCloseTo(0.625);
    pass(1);
    expect(hum()).toBe(0);
  });
});

describe('A hum whose file comes late', () => {
  let audio: AudioManager;
  let engine: EngineSound;
  let answer: () => Promise<void>;
  const heard = () => FakeAudioContext.running();

  beforeEach(() => {
    stubPage();
    let arrive!: () => void;
    const arrived = new Promise<void>((resolve) => { arrive = resolve; });
    vi.stubGlobal('fetch', async (url: string) => { await arrived; return soundServer()(url); });
    answer = async () => {
      arrive();
      await vi.advanceTimersByTimeAsync(0);
    };
    audio = new AudioManager();
    audio.getContext();
    void audio.loadSound('ship_hum', 'audio/ship_hum.mp3');
    engine = new EngineSound(audio);
    engine.start();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('starts then, once, while the ship flies', async () => {
    engine.setSpeed(4);
    expect(heard()).toEqual([]);
    await answer();
    expect(heard()).toEqual(['ship_hum']);
    engine.start();
    expect(heard()).toEqual(['ship_hum']);
    expect(hum()).toBe(1);
  });

  it('is silent if the ship stands still, and fades in when it flies on', async () => {
    engine.setSpeed(0);
    await answer();
    expect(heard()).toEqual(['ship_hum']);
    expect(hum()).toBe(0);
    engine.setSpeed(4);
    pass(1);
    expect(hum()).toBe(1);
  });

  it.each(['stop', 'dispose'] as const)('never starts after %s()', async (end) => {
    engine.setSpeed(4);
    engine[end]();
    await answer();
    engine.setSpeed(4);
    expect(FakeAudioContext.started).toEqual([]);
  });

  it('waits for the end of a pause', async () => {
    audio.paused = true;
    await answer();
    expect(FakeAudioContext.all[0].state).toBe('suspended');
    expect(FakeAudioContext.all[0].currentTime).toBe(0);
    audio.paused = false;
    expect(FakeAudioContext.all[0].state).toBe('running');
    expect(heard()).toEqual(['ship_hum']);
  });
});
