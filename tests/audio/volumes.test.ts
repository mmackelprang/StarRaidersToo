import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { EFFECTS, MUSIC, preloadAllAudio } from '@/audio/AudioPreloader';
import { PhotonSoundPool } from '@/audio/PhotonSoundPool';
import { SoundEffects } from '@/audio/SoundEffects';
import { sectorClips } from '@/audio/VoiceAnnouncer';
import { VOLUMES } from '@/audio/volumes';
import { FakeAudioContext, soundServer } from '../helpers/audio';

const IOS: [number, string[]][] = [
  [0.5, ['torpedo_fail', 'beep', 'shieldsUp', 'shieldsDown', 'galacticMap', 'alert', 'enemyAlert', 'refuelComplete', 'badIdea',
    'AlphaSector', 'BetaSector', 'GammaSector', 'DeltaSector']],
  [0.6, ['forcefieldHit', 'hullHit', 'death', 'explosion', 'explosion2', 'explosion3', 'explosion4']],
  [0.9, ['warpStart', 'warpEnd']],
  [1, ['ship_hum', 'photon_sound', 'dreadnaught', 'zylonHope', 'wopr', 'Shields10', 'Shields100', 'ShieldsFailure', ...sectorClips(65)]],
];

describe('Volumes', () => {
  beforeEach(() => {
    FakeAudioContext.reset();
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('fetch', soundServer());
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  async function loaded(): Promise<AudioManager> {
    const audio = new AudioManager();
    audio.getContext();
    await preloadAllAudio(audio);
    return audio;
  }

  it.each(IOS)('%d is what iOS gives to %j', async (volume, names) => {
    const audio = await loaded();
    for (const name of names) {
      audio.playSound(name);
      expect([name, FakeAudioContext.gainOf(name)]).toEqual([name, volume]);
    }
  });

  it('the sounds of the game do not have their own idea of it', async () => {
    const audio = await loaded();
    const effects = new SoundEffects(audio);
    const torpedoes = new PhotonSoundPool(audio);
    const sounds: [string, () => void][] = [
      ['photon_sound', () => torpedoes.play()],
      ['torpedo_fail', () => torpedoes.playFail()],
      ['beep', () => effects.beep()],
      ['death', () => effects.deathExplosion()],
      ['shieldsUp', () => effects.shieldsUp()],
      ['shieldsDown', () => effects.shieldsDown()],
      ['forcefieldHit', () => effects.shieldHit()],
      ['alert', () => effects.alert()],
      ['enemyAlert', () => effects.enemyAlert()],
      ['refuelComplete', () => effects.refuelComplete()],
      ['badIdea', () => effects.badIdea()],
      ['galacticMap', () => effects.playClip('galacticMap')],
    ];
    for (const [name, play] of sounds) {
      play();
      expect([name, FakeAudioContext.gainOf(name)]).toEqual([name, VOLUMES[name]]);
    }
  });
});

describe('Sound files', () => {
  it('the effects are asked for first, because the music is most of the bytes', async () => {
    const asked: string[] = [];
    const audio = { loadSound: async (name: string) => { asked.push(name); return null; } };
    await preloadAllAudio(audio as unknown as AudioManager);
    expect(asked[0]).toBe('beep');
    expect(asked.slice(-2)).toEqual([...MUSIC]);
  });

  const files = Object.keys(import.meta.glob('/public/audio/*')).map((path) => path.split('/').pop()!.replace('.mp3', '')).sort();
  const preloaded: string[] = [...EFFECTS, ...MUSIC];

  it('exactly those in public/audio are loaded, each once', () => {
    expect([...preloaded].sort()).toEqual(files);
  });

  it('every sound with a volume exists', () => {
    expect(Object.keys(VOLUMES).filter((name) => !files.includes(name))).toEqual([]);
  });

  it('every sector can be named', () => {
    const clips = Array.from({ length: 128 }, (_, index) => sectorClips(index)).flat();
    expect(clips.filter((name) => !files.includes(name))).toEqual([]);
  });
});
