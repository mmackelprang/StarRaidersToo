import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { PhotonSoundPool } from '@/audio/PhotonSoundPool';
import { FakeAudioContext, soundServer } from '../helpers/audio';

beforeEach(() => {
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', soundServer());
});
afterEach(() => { vi.unstubAllGlobals(); });

it('torpedoes in quick succession are heard together, as with the four players of iOS', async () => {
  const audio = new AudioManager();
  audio.getContext();
  await audio.loadSound('photon_sound', 'audio/photon_sound.mp3');
  const pool = new PhotonSoundPool(audio);
  for (let i = 0; i < 4; i++) pool.play();
  expect(FakeAudioContext.running()).toEqual(Array(4).fill('photon_sound'));
});
