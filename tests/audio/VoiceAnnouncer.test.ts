import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { AudioManager } from '@/audio/AudioManager';
import { VoiceAnnouncer } from '@/audio/VoiceAnnouncer';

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
  return { voice: new VoiceAnnouncer(audio as unknown as AudioManager), started, stopped };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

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
    const { voice, started } = setUp();
    voice.announceSector(0); // 3 clips
    voice.announceShields(90);
    voice.announceShields(80);
    vi.advanceTimersByTime(2900);
    expect(started).toEqual(['entering_sector', 'alpha', 'zero']);
    vi.advanceTimersByTime(200);
    expect(started.slice(3)).toEqual(['Shields80']);
    vi.advanceTimersByTime(5000);
    expect(started).toHaveLength(4);
  });

  it('cuts another message short for the failure, and forgets one that waits', () => {
    const { voice, started, stopped } = setUp();
    voice.announceSector(0);
    voice.announceShields(10);
    voice.announceShields(0);
    expect(stopped).toEqual(['entering_sector', 'alpha', 'zero']);
    vi.advanceTimersByTime(5000);
    expect(started.slice(3)).toEqual(['ShieldsFailure']);
  });

  it('lets the failure finish, although the message before it would have ended earlier', () => {
    const { voice, started } = setUp();
    voice.announceSector(0); // Would end after 3 seconds
    vi.advanceTimersByTime(2500);
    voice.announceShields(0); // Ends after 3.5
    vi.advanceTimersByTime(900);
    voice.announceSector(0);
    expect(started.at(-1)).toBe('ShieldsFailure');
    vi.advanceTimersByTime(200);
    voice.announceSector(0);
    expect(started.at(-1)).toBe('zero');
  });

  it('falls silent when disposed', () => {
    const { voice, stopped } = setUp();
    voice.announceSector(0);
    voice.announceShields(70);
    voice.dispose();
    expect(stopped).toHaveLength(3);
    expect(vi.getTimerCount()).toBe(0);
  });
});
