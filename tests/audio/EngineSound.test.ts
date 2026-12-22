import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { EngineSound } from '@/audio/EngineSound';
import { FakeAudioContext } from '../helpers/audio';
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
