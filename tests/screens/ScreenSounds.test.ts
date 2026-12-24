import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { ALL_AUDIO, loadAudio } from '@/audio/AudioPreloader';
import { Difficulty, type GameSettings } from '@/core/types';
import { GameOverScreen } from '@/screens/GameOverScreen';
import { MainMenu } from '@/screens/MainMenu';
import { PrologueScreen } from '@/screens/PrologueScreen';
import { FakeAudioContext } from '../helpers/audio';
import { FakeElement, fakeEvent, media } from '../helpers/dom';
import { stubPage } from '../helpers/game';

const play = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);
const settings: GameSettings = { difficulty: Difficulty.Novice, prologueEnabled: true, invertedAxis: false };

let audio: AudioManager;
let page: FakeElement;

beforeEach(() => {
  stubPage();
  audio = new AudioManager();
  page = new FakeElement();
  void loadAudio(audio, ALL_AUDIO);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function click(text: string): void {
  page.all().find((e) => e.tag === 'button' && e.textContent.includes(text))!.dispatchEvent(fakeEvent('click'));
}

describe('The menu', () => {
  const show = () => {
    const menu = new MainMenu(page.asHtml(), settings, { onStartGame: () => {}, onSettingsChanged: () => {}, onGuide: () => {} }, audio);
    menu.show();
    return menu;
  };

  it('is silent until the first click, and then has music', async () => {
    const menu = show();
    await play(5);
    expect(FakeAudioContext.all).toEqual([]);
    audio.getContext(); // main.ts, at the first click or key
    await play(0.1);
    expect(FakeAudioContext.started).toEqual(['dreadnaught']);
    menu.dispose();
  });

  it('beeps with every button, the first click included', async () => {
    const menu = show();
    audio.getContext();
    for (const button of ['Difficulty', 'PROLOGUE', 'INVERT', 'START']) {
      click(button);
      await play(0.1);
      expect(FakeAudioContext.started.filter((name) => name === 'beep')).toHaveLength(1);
      FakeAudioContext.started = [];
    }
    menu.dispose();
  });

  /** The menu on a slow connection. arrive() lets the beep through */
  function slowMenu() {
    let arrive!: () => void;
    const held = new Promise<void>((resolve) => { arrive = resolve; });
    vi.stubGlobal('fetch', async () => ({ arrayBuffer: () => held.then(() => 'beep') }));
    audio = new AudioManager();
    void audio.loadSound('beep', 'audio/beep.mp3');
    audio.getContext();
    return { menu: show(), arrive };
  }

  it('beeps once for many clicks before the beep is there', async () => {
    const { menu, arrive } = slowMenu();
    for (let i = 0; i < 5; i++) click('Difficulty');
    arrive();
    await play(0.1);
    expect(FakeAudioContext.started).toEqual(['beep']);
    click('Difficulty');
    await play(0.1);
    expect(FakeAudioContext.started).toEqual(['beep', 'beep']);
    menu.dispose();
  });

  it('does not beep any more on the next screen', async () => {
    const { menu, arrive } = slowMenu();
    click('START');
    menu.hide();
    arrive();
    await play(0.1);
    expect(FakeAudioContext.started).toEqual([]);
    menu.dispose();
  });

  it('goes through the difficulties as iOS does', () => {
    const menu = show();
    const seen = Array.from({ length: 5 }, () => {
      click('Difficulty');
      return page.all().find((e) => e.textContent.startsWith('Difficulty'))!.textContent;
    });
    expect(seen).toEqual(['Pilot', 'Commander', 'Warrior', 'Zylon Lord', 'Cadet'].map((name) => `Difficulty: ${name}`));
    menu.dispose();
  });

  it('fades its music when the game starts, and has it again afterwards', async () => {
    const menu = show();
    audio.getContext();
    await play(0.1);
    click('START');
    await play(1);
    menu.hide();
    expect(FakeAudioContext.running()).toEqual(['dreadnaught']);
    expect(FakeAudioContext.gainOf('dreadnaught')).toBeCloseTo(1 / 3, 1);
    await play(0.6);
    expect(FakeAudioContext.running()).toEqual([]);
    FakeAudioContext.started = [];
    menu.show();
    await play(0.1);
    expect(FakeAudioContext.started).toEqual(['dreadnaught']);
    menu.dispose();
    expect(FakeAudioContext.running()).toEqual([]);
  });
});

describe('The prologue', () => {
  it('has music all the time, and rattles only while letters appear', async () => {
    const prologue = new PrologueScreen(page.asHtml(), () => {}, audio);
    audio.getContext();
    prologue.show();
    await play(0.5);
    expect(FakeAudioContext.started).toEqual(['zylonHope']);
    expect(FakeAudioContext.looping).toEqual(new Set());
    await play(1);
    expect(FakeAudioContext.looping).toEqual(new Set(['wopr']));
    expect(FakeAudioContext.gainOf('wopr')).toBe(1);
    await play(1.6); // The first message is complete, and the second one waits
    expect(FakeAudioContext.looping).toEqual(new Set());
    await play(1.2);
    expect(FakeAudioContext.looping).toEqual(new Set(['wopr']));

    click('SKIP');
    expect(FakeAudioContext.looping).toEqual(new Set());
    prologue.hide();
    await play(1.6);
    expect(FakeAudioContext.running()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ends its music by itself when nobody skips it', async () => {
    let done = false;
    const prologue = new PrologueScreen(page.asHtml(), () => { done = true; }, audio);
    audio.getContext();
    prologue.show();
    for (let i = 0; i < 100 && !done; i++) await play(1);
    expect(done).toBe(true);
    prologue.hide();
    await play(2.1);
    expect(FakeAudioContext.running()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('the end screen rattles while it types, and falls silent when it is left', async () => {
  const screen = new GameOverScreen(page.asHtml(), () => {}, audio);
  audio.getContext();
  screen.showWithResults('Victory is ours', 0, 1);
  await play(0.5);
  expect(FakeAudioContext.running()).toEqual([]);
  await play(1);
  expect(FakeAudioContext.running()).toEqual(['wopr']);
  screen.hide();
  expect(FakeAudioContext.running()).toEqual([]);
  screen.showWithResults('Victory is ours', 0, 1);
  await play(10);
  expect(FakeAudioContext.running()).toEqual([]);
  screen.dispose();
  expect(vi.getTimerCount()).toBe(0);
});

it('the prologue has the lines of iOS on a wide screen, and lets a narrow one break them', async () => {
  const story = async (...matching: string[]) => {
    media.set(...matching);
    const prologue = new PrologueScreen(page.asHtml(), () => {}, audio);
    prologue.show();
    await play(40);
    const text = page.all().find((e) => e.className === 'telemetry-text')!.visibleText();
    prologue.dispose();
    return text;
  };
  expect(await story()).toContain('peaceful Zylon\nsystems like');
  const narrow = await story('(max-width: 800px)');
  expect(narrow).toContain('peaceful Zylon systems like an unstoppable virus.\n\nThe STAR RAIDERS.\n\nWith');
  expect(narrow).toContain('In just four cycles, a single raider');
});

it('and breaks them anew when the screen is turned while they are typed', async () => {
  const prologue = new PrologueScreen(page.asHtml(), () => {}, audio);
  const story = () => {
    const text = page.all().find((e) => e.className === 'telemetry-text')!;
    return text.visibleText() + text.all().map((e) => e.attributes['data-text'] ?? '').join('');
  };
  prologue.show();
  await play(5);
  const typed = () => page.all().find((e) => e.className === 'telemetry-text')!.visibleText().length;
  const before = typed();
  media.set('(max-width: 800px)');
  expect(typed()).toBe(before);
  expect(story()).toContain('peaceful Zylon systems like');
  expect(story()).toContain('In just four cycles, a single raider');
  await play(15);
  expect(story()).toContain('peaceful Zylon systems like an unstoppable virus.\n\nThe STAR RAIDERS.\n\nWith');
  media.set();
  expect(story()).toContain('peaceful Zylon\nsystems like');
  prologue.dispose();
  media.set('(max-width: 800px)');
});
