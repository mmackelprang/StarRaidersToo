/**
 * Runs the whole Game without a browser, on vitest's fake timers and with a sound card that only takes notes.
 * The test file must replace the engine itself, because vi.mock() works only there:
 *
 *   vi.mock('@babylonjs/core/Engines/engine', async () => (await import('../helpers/engine')).fakeEngineModule());
 */

import { vi } from 'vitest';
import { Logger } from '@babylonjs/core/Misc/logger';
import { ShipType } from '@/core/types';
import { Game } from '@/Game';
import { installUatHook, type SectorSetup, type UatHook } from '@/dev/uatHook';
import { FakeElement, fakeEvent, stubBrowser } from './dom';

// Without this, Babylon.js prints its version for every game
Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;

/** Every file of public/audio lasts this long here */
export const CLIP_SECONDS = 1;

interface FakeBuffer { name: string; duration: number }

/** Counts what is started. `state` is that of a real AudioContext */
export class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  static started: string[] = [];

  state = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = {};

  constructor() {
    FakeAudioContext.all.push(this);
  }
  async suspend() { this.state = 'suspended'; }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() {
    return { gain: { value: 1 }, connect() {}, disconnect() {} };
  }
  createBuffer(): FakeBuffer {
    return { name: 'silence', duration: 0 };
  }
  createBufferSource() {
    return {
      buffer: null as FakeBuffer | null,
      connect() {},
      disconnect() {},
      start() { FakeAudioContext.started.push(this.buffer!.name); },
      stop() {},
    };
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      connect() {},
      disconnect() {},
      start() { FakeAudioContext.started.push('tone'); },
      stop() {},
    };
  }
  async decodeAudioData(name: unknown): Promise<FakeBuffer> {
    return { name: String(name), duration: CLIP_SECONDS };
  }
}

export interface RunningGame {
  game: Game;
  /** Reads the game and arranges situations, as in the UAT suite */
  uat: UatHook;
  state(): Extract<ReturnType<UatHook['snapshot']>, { playing: true }>;
  press(code: string): void;
  play(seconds: number): Promise<void>;
  /** Click a button of the page */
  click(text: string): void;
  page: FakeElement;
  /** What the player can read now, apart from what is hidden */
  shows(text: string): boolean;
  /** Sounds started since the last call */
  sounds(): string[];
  /** How the game ended, or null */
  end(): string | null;
}

/** Four starbases and one far enemy, so that nothing ends the game by itself. The ship is in 64 */
const QUIET: Record<number, SectorSetup> = {
  0: 'starbase', 40: 'starbase', 90: 'starbase', 127: 'starbase', 110: [ShipType.Scout],
};

/** Call it before the first startGame() of a test. Undo it with vi.useRealTimers() and vi.unstubAllGlobals() */
export function stubPage(): EventTarget {
  vi.useFakeTimers();
  const window = stubBrowser();
  FakeAudioContext.all = [];
  FakeAudioContext.started = [];
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  // The object viewer asks for its light with it. There is no answer here
  vi.stubGlobal('XMLHttpRequest', class extends EventTarget { open() {} send() {} abort() {} });
  vi.stubGlobal('fetch', async (url: string) => ({
    arrayBuffer: async () => url.split('/').pop()!.replace('.mp3', ''),
  }));
  return window;
}

export async function startGame(sectors: Record<number, SectorSetup> = {}): Promise<RunningGame> {
  const page = new FakeElement();
  const canvas = new FakeElement('canvas');
  page.appendChild(canvas);
  let end: string | null = null;
  const game = new Game(canvas as unknown as HTMLCanvasElement, { onGameEnd: (cause) => { end = cause; } });
  const uat = installUatHook({ screen: () => 'game', game: () => game });
  for (let i = 0; i < 100 && !uat.snapshot().playing; i++) await vi.advanceTimersByTimeAsync(0);

  const state = () => {
    const snapshot = uat.snapshot();
    if (!snapshot.playing) throw new Error('The game did not start');
    return snapshot;
  };
  state();
  uat.draw(false);
  uat.setGalaxy({ ...QUIET, ...sectors });
  FakeAudioContext.started = [];
  return {
    game,
    uat,
    state,
    page,
    press: (code) => {
      window.dispatchEvent(fakeEvent('keydown', { code }));
      window.dispatchEvent(fakeEvent('keyup', { code }));
    },
    play: async (seconds) => { await vi.advanceTimersByTimeAsync(seconds * 1000); },
    click: (text) => {
      page.all().find((e) => e.tag === 'button' && e.textContent === text)!.dispatchEvent(fakeEvent('click'));
    },
    shows: (text) => page.all().some((e) => {
      if (!e.textContent.includes(text)) return false;
      for (let at: FakeElement | null = e; at; at = at.parentElement) {
        if (at.style.display === 'none' || at.style.visibility === 'hidden') return false;
      }
      return true;
    }),
    sounds: () => FakeAudioContext.started.splice(0),
    end: () => end,
  };
}
