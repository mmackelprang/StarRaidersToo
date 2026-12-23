import { describe, it, expect } from 'vitest';
import type { AudioManager } from '@/audio/AudioManager';
import { sectorClips, VoiceAnnouncer } from '@/audio/VoiceAnnouncer';
import { GameClock } from '@/core/GameClock';

const CLIP_SECONDS = 1;

function setUp() {
  /** Clips in the order they were started, and those cut short */
  const started: string[] = [];
  const stopped: string[] = [];
  const context = {
    currentTime: 0,
    createGain: () => ({ gain: { value: 0 }, connect: () => {} }),
    createBufferSource: () => {
      const source = {
        buffer: { name: '' },
        connect: () => {},
        start: () => started.push(source.buffer.name),
        stop: () => stopped.push(source.buffer.name),
      };
      return source;
    },
  };
  const audio = {
    getContext: () => context,
    getMasterGain: () => ({}),
    getBuffer: (name: string) => ({ name, duration: CLIP_SECONDS }),
  };
  const clock = new GameClock();
  return {
    voice: new VoiceAnnouncer(audio as unknown as AudioManager, clock),
    clock,
    play: (seconds: number) => { for (let i = 0; i < seconds * 60; i++) clock.advance(1 / 60, () => {}); },
    started,
    stopped,
  };
}

describe('The clips that name a sector', () => {
  it.each([
    [0, ['alpha', 'zero', 'one']],
    [9, ['alpha', 'one', 'zero']],
    [31, ['alpha', 'three', 'two']],
    [32, ['beta', 'zero', 'one']],
    [65, ['gamma', 'zero', 'two']],
    [127, ['delta', 'three', 'two']],
  ])('count from 1 with two digits, as the HUD does: %i', (index, clips) => {
    expect(sectorClips(index)).toEqual(['entering_sector', ...clips]);
  });
});

describe('Shield announcements', () => {
  it('says the strength. The clip has the word "percent" in it', () => {
    const { voice, started } = setUp();
    voice.announceShields(70);
    expect(started).toEqual(['Shields70']);
  });

  it.each([[95, 90], [100, 100], [7, 10]])('says no more than there is: at %i it says %i, the lowest clip being 10', (strength, said) => {
    const { voice, started } = setUp();
    voice.announceShields(strength);
    expect(started).toEqual([`Shields${said}`]);
  });

  it('waits for the end of another message, then says only the latest strength', () => {
    const { voice, started, play } = setUp();
    voice.announceSector(0); // 4 clips
    voice.announceShields(90);
    voice.announceShields(80);
    play(3.9);
    expect(started).toEqual(['entering_sector', 'alpha', 'zero', 'one']);
    play(0.2);
    expect(started.slice(4)).toEqual(['Shields80']);
    play(5);
    expect(started).toHaveLength(5);
  });

  it('cuts another message short for the failure, and forgets one that waits', () => {
    const { voice, started, stopped, play } = setUp();
    voice.announceSector(0);
    voice.announceShields(10);
    voice.announceShields(0);
    expect(stopped).toEqual(['entering_sector', 'alpha', 'zero', 'one']);
    play(5);
    expect(started.slice(4)).toEqual(['ShieldsFailure']);
  });

  it('lets the failure finish, although the message before it would have ended earlier', () => {
    const { voice, started, play } = setUp();
    voice.announceSector(0); // Would end after 4 seconds
    play(3.5);
    voice.announceShields(0); // Ends after 4.5
    play(0.9);
    voice.announceSector(0);
    expect(started.at(-1)).toBe('ShieldsFailure');
    play(0.2);
    voice.announceSector(0);
    expect(started.at(-1)).toBe('one');
  });

  it('falls silent when disposed', () => {
    const { voice, started, stopped, play } = setUp();
    voice.announceSector(0);
    voice.announceShields(70);
    voice.dispose();
    expect(stopped).toHaveLength(4);
    play(10);
    expect(started).toHaveLength(4);
  });

  it('knows after a pause that a message is not finished', () => {
    const { voice, clock, started, play } = setUp();
    voice.announceSector(0);
    clock.paused = true; // The sound stands still too
    play(60);
    voice.announceShields(70);
    clock.paused = false;
    expect(started).toHaveLength(4);
    play(4.1);
    expect(started.at(-1)).toBe('Shields70');
  });
});

describe('A lost starbase', () => {
  it.each([[31, 'alpha'], [32, 'beta'], [64, 'gamma'], [127, 'delta']])('in sector %i is one of the %s quadrant', (sector, quadrant) => {
    const { voice, started } = setUp();
    voice.announceStationLost(sector);
    expect(started).toEqual([`${quadrant}StationDestroyed`]);
  });

  it('waits for the end of another message, and comes before the strength of the shields', () => {
    const { voice, started, stopped, play } = setUp();
    voice.announceSector(0); // 4 clips
    voice.announceShields(90);
    voice.announceStationLost(0);
    play(3.9);
    expect(started).toHaveLength(4);
    play(0.2);
    expect(started.slice(4)).toEqual(['alphaStationDestroyed']);
    voice.announceShields(80);
    play(5);
    expect(started.slice(4)).toEqual(['alphaStationDestroyed', 'Shields80']);
    expect(stopped).toEqual([]);
  });

  it('is still told after the failure of the shields, which cut the message before it short', () => {
    const { voice, started, play } = setUp();
    voice.announceSector(0);
    voice.announceStationLost(0);
    voice.announceShields(10);
    voice.announceShields(0);
    play(5);
    expect(started.slice(4)).toEqual(['ShieldsFailure', 'alphaStationDestroyed']);
  });

  it('is told again after the failure of the shields, if that cut it short, and only once', () => {
    const { voice, started, stopped, play } = setUp();
    voice.announceStationLost(0);
    play(0.5);
    voice.announceShields(0);
    expect(stopped).toEqual(['alphaStationDestroyed']);
    play(5);
    voice.announceShields(0);
    play(5);
    expect(started).toEqual(['alphaStationDestroyed', 'ShieldsFailure', 'alphaStationDestroyed', 'ShieldsFailure']);
  });

  it.each(['starbase', 'strength'])('forgetWaiting() drops a %s that waits, but lets the voice finish', (what) => {
    const { voice, started, stopped, play } = setUp();
    voice.announceSector(0);
    if (what === 'starbase') voice.announceStationLost(0);
    else voice.announceShields(50);
    voice.forgetWaiting();
    play(5);
    expect(started).toHaveLength(4);
    expect(stopped).toEqual([]);
  });

  it('is not told any more when the voice falls silent', () => {
    const { voice, started, play } = setUp();
    voice.announceSector(0);
    voice.announceStationLost(0);
    voice.stop();
    play(5);
    voice.announceSector(0);
    play(5);
    expect(started).toHaveLength(8);
  });
});
