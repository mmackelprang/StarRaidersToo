/**
 * Runs the whole Game without a browser, on vitest's fake timers and with a sound card that only takes notes.
 * The test file must replace the engine itself, because vi.mock() works only there:
 *
 *   vi.mock('@babylonjs/core/Engines/engine', async () => (await import('../helpers/engine')).fakeEngineModule());
 */

import { vi } from 'vitest';
import { Logger } from '@babylonjs/core/Misc/logger';
import { AudioManager } from '@/audio/AudioManager';
import { ShipType } from '@/core/types';
import { Game } from '@/Game';
import { installUatHook, type SectorSetup, type UatHook } from '@/dev/uatHook';
import { FakeAudioContext, soundServer } from './audio';
import { FakeElement, fakeEvent, stubBrowser } from './dom';

// Without this, Babylon.js prints its version for every game
Logger.LogLevels = Logger.WarningLogLevel | Logger.ErrorLogLevel;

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
  FakeAudioContext.reset();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('navigator', { getGamepads: () => [] });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('fetch', soundServer());
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  return window;
}

/** What the player can read on the page now, apart from what is hidden */
export function pageShows(page: FakeElement, text: string): boolean {
  return page.visibleText().includes(text);
}

/** A game that has only begun to load its sounds */
export function openGame(
  audioManager: AudioManager,
  onGameEnd = (_cause: string) => {},
  onFailure = (error: unknown): void => { throw error; },
) {
  const page = new FakeElement();
  const canvas = new FakeElement('canvas');
  page.appendChild(canvas);
  const game = new Game(canvas as unknown as HTMLCanvasElement, { audioManager, onGameEnd, guide: { open: () => {}, isOpen: false }, onFailure });
  const uat = installUatHook({ screen: () => 'game', game: () => game });
  return { game, page, uat };
}

/** The page has one AudioManager for all its games. Without one, this game gets its own */
export async function startGame(sectors: Record<number, SectorSetup> = {}, audioManager = new AudioManager()): Promise<RunningGame> {
  let end: string | null = null;
  const { game, page, uat } = openGame(audioManager, (cause) => { end = cause; });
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
    shows: (text) => pageShows(page, text),
    sounds: () => FakeAudioContext.started.splice(0),
    end: () => end,
  };
}
