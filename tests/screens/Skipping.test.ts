import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { ALL_AUDIO, loadAudio } from '@/audio/AudioPreloader';
import { ScreenManager } from '@/core/ScreenManager';
import { END_GAME_CAUSES } from '@/core/RankCalculator';
import { GameOverScreen } from '@/screens/GameOverScreen';
import { PrologueScreen } from '@/screens/PrologueScreen';
import { waitForResult } from '@/screens/ResultWait';
import { FakeAudioContext } from '../helpers/audio';
import { FakeElement, fakeEvent, media } from '../helpers/dom';
import { pageShows, stubPage } from '../helpers/game';

const play = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

let window: EventTarget;
let audio: AudioManager;
let page: FakeElement;
beforeEach(() => {
  window = stubPage();
  audio = new AudioManager();
  page = new FakeElement();
  void loadAudio(audio, ALL_AUDIO);
  audio.getContext();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const enter = () => { window.dispatchEvent(fakeEvent('keydown', { code: 'Enter' })); };
/** As a browser does it: the window first, because it listens in the capture phase, then the button */
const click = (button?: string) => {
  window.dispatchEvent(fakeEvent('pointerdown', { button: 0 }));
  window.dispatchEvent(fakeEvent('click'));
  if (button) page.all().find((e) => e.tag === 'button' && e.textContent.includes(button))!.dispatchEvent(fakeEvent('click'));
};

describe('The prologue', () => {
  const show = () => {
    const leave = vi.fn();
    const screen = new PrologueScreen(page.asHtml(), leave, audio);
    screen.show();
    return { screen, leave };
  };

  it.each([['Enter', enter], ['a click', click], ['a click on SKIP', () => click('SKIP')]])(
    'is left by %s, once, and falls silent', async (_, press) => {
      const { screen, leave } = show();
      await play(1.5);
      expect(FakeAudioContext.looping).toEqual(new Set(['wopr']));
      press();
      press();
      expect(leave).toHaveBeenCalledTimes(1);
      expect(FakeAudioContext.looping).toEqual(new Set());
      await play(1.6);
      expect(FakeAudioContext.running()).toEqual([]);
      expect(vi.getTimerCount()).toBe(0);
      screen.hide();
      enter();
      expect(leave).toHaveBeenCalledTimes(1);
    });

  it('is left from the first moment on, and can be seen and left again', () => {
    const { screen, leave } = show();
    enter();
    expect(leave).toHaveBeenCalledTimes(1);
    screen.hide();
    screen.show();
    enter();
    expect(leave).toHaveBeenCalledTimes(2);
    screen.dispose();
    enter();
    expect(leave).toHaveBeenCalledTimes(2);
  });

  it('has the place of its last line from the start', () => {
    const { screen } = show();
    const ahead = page.all().map((e) => e.attributes['data-text'] ?? '').join('');
    expect(ahead).toMatch(/^Forty centons ago[^]*40AFFE\]$/);
    expect(pageShows(page, 'Forty')).toBe(false);
    screen.dispose();
  });
});

describe('The wait for the result', () => {
  it('takes 2 seconds, and Enter or a click ends it after the first half second', async () => {
    const show = vi.fn();
    const skip = vi.fn();
    waitForResult(show, skip);
    await play(1.95);
    expect(show).not.toHaveBeenCalled();
    await play(0.1);
    expect(show).toHaveBeenCalledTimes(1);
    expect(skip).not.toHaveBeenCalled();
    enter();
    expect([show.mock.calls.length, skip.mock.calls.length]).toEqual([1, 0]);

    for (const press of [enter, click]) {
      show.mockClear();
      skip.mockClear();
      waitForResult(show, skip);
      await play(0.4);
      press();
      expect(show).not.toHaveBeenCalled();
      await play(0.2);
      press();
      press();
      await play(3);
      expect([show.mock.calls.length, skip.mock.calls.length]).toEqual([1, 1]);
    }
  });

  it('can be given up', async () => {
    const show = vi.fn();
    waitForResult(show, show)();
    await play(1);
    enter();
    await play(3);
    expect(show).not.toHaveBeenCalled();
  });
});

it.each([
  [END_GAME_CAUSES.victory, false],
  [END_GAME_CAUSES.allStationsDestroyed, false],
  [END_GAME_CAUSES.playerDestroyed, true],
  [END_GAME_CAUSES.energyDepleted, true],
])('The rank after "%s" is posthumous: %s', async (cause, isPosthumous) => {
  const screen = new GameOverScreen(page.asHtml(), vi.fn(), audio);
  screen.showWithResults(cause, 0, 1);
  await play(12);
  expect(pageShows(page, 'Rank: SPACE ACE')).toBe(true);
  expect(pageShows(page, 'Posthumous')).toBe(isPosthumous);
  screen.hide();
});

describe('The result', () => {
  const open = () => {
    const leave = vi.fn();
    const screen = new GameOverScreen(page.asHtml(), leave, audio);
    screen.showWithResults('Victory is ours', 0, 1);
    return { screen, leave };
  };

  it.each([['before the first letter', 0], ['while it is typed', 1.4]])('is there at once with a press %s, and the next press leaves', async (_, seconds) => {
    const { screen, leave } = open();
    await play(0.9);
    enter(); // Before the change of the screens is over
    screen.show();
    expect(pageShows(page, 'Rank: SPACE ACE')).toBe(false);
    await play(seconds);
    click();
    expect(pageShows(page, 'Rank: SPACE ACE')).toBe(true);
    expect(FakeAudioContext.looping).toEqual(new Set());
    expect(leave).not.toHaveBeenCalled();
    await play(0.6);
    expect(FakeAudioContext.looping).toEqual(new Set()); // Nor does it begin to type again
    enter();
    enter();
    expect(leave).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    screen.hide();
  });

  it('is left by the first press once all of it is typed', async () => {
    const { screen, leave } = open();
    screen.show();
    await play(8);
    click();
    expect(leave).toHaveBeenCalledTimes(1);
    screen.hide();
  });

  it.each([['anywhere', undefined], ['on RETURN TO BASE', 'RETURN']])('is not left by a player who still fires as fast as possible %s, but by the first press after that', async (_, button) => {
    const { screen, leave } = open();
    screen.show();
    for (let i = 0; i < 20; i++) {
      click(button);
      await play(0.2);
    }
    expect(leave).not.toHaveBeenCalled();
    expect(pageShows(page, 'Rank: SPACE ACE')).toBe(true);
    await play(0.5);
    click(button);
    expect(leave).toHaveBeenCalledTimes(1);
    screen.hide();
  });

  it('is left by Space on the button, which makes a click without a pointer', async () => {
    const { screen, leave } = open();
    screen.show();
    await play(8);
    page.all().find((e) => e.tag === 'button' && e.textContent.includes('RETURN'))!.dispatchEvent(fakeEvent('click'));
    expect(leave).toHaveBeenCalledTimes(1);
    screen.hide();
  });

  it('RETURN TO BASE works once', async () => {
    const { screen, leave } = open();
    screen.show();
    await play(10);
    click('RETURN');
    click('RETURN');
    expect(leave).toHaveBeenCalledTimes(1);
    screen.hide();
    screen.showWithResults('Victory is ours', 0, 1);
    screen.show();
    await play(10);
    click('RETURN');
    expect(leave).toHaveBeenCalledTimes(2);
    screen.dispose();
  });

  it('says how to go on: with a mouse, or with a finger', () => {
    const { screen } = open();
    screen.show();
    expect(pageShows(page, 'ENTER OR CLICK TO CONTINUE')).toBe(true);
    screen.hide();
    media.set('(pointer: coarse)');
    screen.show();
    expect(pageShows(page, 'TAP TO CONTINUE')).toBe(true);
    expect(pageShows(page, 'ENTER')).toBe(false);
    screen.dispose();
  });
});

describe('The change of screens', () => {
  function setUp() {
    const shown: string[] = [];
    const manager = new ScreenManager(page.asHtml());
    for (const name of ['mainMenu', 'prologue', 'game', 'gameOver'] as const) {
      manager.registerScreen(name, { show: () => shown.push(name), hide: () => {}, dispose: () => {} });
    }
    manager.showImmediate('mainMenu');
    return { manager, shown, overlay: page.children[0].style };
  }

  it('happens once, although a held key asks for it again and again', async () => {
    const { manager, shown } = setUp();
    for (let i = 0; i < 9; i++) {
      manager.transitionTo('prologue');
      await play(0.1);
    }
    await play(3);
    expect(shown).toEqual(['mainMenu', 'prologue']);
  });

  it('can begin while the one before still fades in, and stays covered until its own end', async () => {
    const { manager, shown, overlay } = setUp();
    manager.transitionTo('prologue');
    await play(1.1);
    manager.transitionTo('game');
    expect(overlay.opacity).toBe('1');
    await play(0.95); // The first one would be over
    expect(overlay.pointerEvents).toBe('all');
    await play(0.1);
    expect(shown).toEqual(['mainMenu', 'prologue', 'game']);
    await play(1);
    expect([overlay.opacity, overlay.pointerEvents]).toEqual(['0', 'none']);
    expect(vi.getTimerCount()).toBe(0);
  });
});
