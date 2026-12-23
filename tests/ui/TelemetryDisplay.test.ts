import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { TelemetryDisplay } from '@/ui/TelemetryDisplay';
import { FakeElement, fakeEvent, media } from '../helpers/dom';
import { stubPage } from '../helpers/game';

beforeEach(() => { stubPage(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const play = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000);

function setUp() {
  const page = new FakeElement();
  const display = new TelemetryDisplay(page.asHtml(), new AudioManager());
  display.show();
  const [box] = page.children;
  const parts = () => box.all();
  const spans = () => parts().filter((e) => e.tag === 'span');
  return {
    display,
    box,
    /** What can be read, without the cursor */
    typed: () => box.visibleText().replace(/^\n/, '').replace(/_$/, ''),
    /** What takes up space although nobody can read it yet */
    ahead: () => parts().map((e) => e.attributes['data-text'] ?? '').join(''),
    cursorIsShown: () => spans().some((e) => e.textContent === '_' && e.style.display !== 'none' && e.style.visibility !== 'hidden'),
    /** How solid the letters are that still fade in, oldest first */
    fades: () => spans().filter((e) => e.textContent !== '' && e.style.color)
      .map((e) => Number(/\/ ([\d.]+)\)/.exec(e.style.color)![1])),
  };
}

it('a text that is too long moves up while it is typed, unless the player scrolled back', async () => {
  const { display, box } = setUp();
  const scrollTo = (top: number) => {
    box.scrollTop = top;
    box.dispatchEvent(fakeEvent('scroll'));
  };
  /** The next letter makes the text this high */
  const type = async (height: number) => {
    box.scrollHeight = height;
    await play(0.1);
  };
  box.clientHeight = 300;
  display.appendMessage('a long text', 0.1);
  await type(400);
  expect(box.scrollTop).toBe(400); // The browser stops at the end: 100
  scrollTo(100);
  await type(420);
  expect(box.scrollTop).toBe(420);
  scrollTo(30);
  await type(440);
  expect(box.scrollTop).toBe(30);
  scrollTo(140);
  await type(460);
  expect(box.scrollTop).toBe(460);

  scrollTo(30);
  display.writeMessage('the next text', 0.1);
  await type(480);
  expect(box.scrollTop).toBe(480);
  display.dispose();
});

describe('The space of a text', () => {
  it('is that of the finished text from the first letter on, whatever is typed', async () => {
    const { display, typed, ahead } = setUp();
    display.appendMessage('Repairs completed', 0.1);
    const lengths = new Set<number>();
    for (let i = 0; i < 25; i++) {
      expect(typed() + ahead()).toBe('Repairs completed');
      lengths.add(typed().length);
      await play(0.1);
    }
    expect(lengths.size).toBeGreaterThan(10);
    expect(ahead()).toBe('');
    display.dispose();
  });

  it('can be reserved for several messages, which come one after the other', async () => {
    const { display, typed, ahead } = setUp();
    display.reserve('One. Two. Three.');
    expect([typed(), ahead()]).toEqual(['', 'One. Two. Three.']);
    display.appendMessage('One.', 0.05);
    await play(1);
    expect([typed(), ahead()]).toEqual(['One.', ' Two. Three.']);
    display.appendMessage(' Two.', 0.05);
    await play(0.12);
    expect(typed() + ahead()).toBe('One. Two. Three.');
    await play(1);
    expect([typed(), ahead()]).toEqual(['One. Two.', ' Three.']);
    display.clear();
    expect([typed(), ahead()]).toEqual(['', '']);
    display.dispose();
  });
});

describe('The letters', () => {
  it('come at an even speed, however long a frame takes', async () => {
    const { display, typed } = setUp();
    let frameMs = 16;
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => draw(performance.now()), frameMs));
    const text = 'x'.repeat(200);
    display.appendMessage(text, 0.037);
    for (const ms of [16, 8, 33, 7, 70]) {
      frameMs = ms;
      const before = typed().length;
      await play(0.74); // 20 letters
      expect(Math.abs(typed().length - before - 20)).toBeLessThanOrEqual(2);
    }
    display.dispose();
  });

  it('do not come all at once after a time without frames, as in a hidden tab', async () => {
    const { display, typed } = setUp();
    let hidden = false;
    const waiting: (() => void)[] = [];
    vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => setTimeout(() => {
      if (hidden) waiting.push(() => draw(performance.now()));
      else draw(performance.now());
    }, 16));
    display.appendMessage('x'.repeat(200), 0.05);
    await play(1);
    const before = typed().length;
    hidden = true;
    await play(5);
    hidden = false;
    waiting.splice(0).forEach((draw) => draw());
    expect(typed().length - before).toBeLessThanOrEqual(3);
    await play(1);
    expect(typed().length - before).toBeLessThanOrEqual(23);
    display.dispose();
  });

  it('stand still during a pause, and go on where they were', async () => {
    const { display, typed } = setUp();
    display.appendMessage('x'.repeat(100), 0.05);
    await play(1);
    display.paused = true;
    const before = typed().length;
    await play(10);
    expect(typed().length).toBe(before);
    display.paused = false;
    await play(0.5);
    expect(typed().length - before).toBeGreaterThan(7);
    expect(typed().length - before).toBeLessThan(12);
    display.dispose();
  });

  it('fade in softly, the newest last, and are solid soon after the end', async () => {
    const { display, fades } = setUp();
    display.appendMessage('x'.repeat(20), 0.037);
    await play(0.4);
    const seen = fades();
    expect(seen.length).toBeGreaterThanOrEqual(2);
    expect(seen.length).toBeLessThanOrEqual(3);
    expect(seen).toEqual([...seen].sort((a, b) => b - a));
    expect(seen.every((alpha) => alpha >= 0 && alpha < 1)).toBe(true);
    await play(1);
    expect(fades()).toEqual([]);
    display.dispose();
  });

  it('do not fade for players who want less motion', async () => {
    media.set('(prefers-reduced-motion: reduce)');
    const { display, fades, typed } = setUp();
    display.appendMessage('x'.repeat(20), 0.037);
    for (let i = 0; i < 50; i++) {
      await play(0.02);
      expect(fades()).toEqual([]);
    }
    expect(typed()).toBe('x'.repeat(20));
    display.dispose();
  });

  it('are complete before the end is told, once', async () => {
    const { display, typed } = setUp();
    const ends: string[] = [];
    display.appendMessage('Two words', 0.05, () => ends.push(typed()));
    expect(display.isWriting).toBe(true);
    await play(3);
    expect(ends).toEqual(['Two words']);
    expect(display.isWriting).toBe(false);
    display.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stop with abort(), and what was typed stays, with the space of the rest', async () => {
    const { display, typed, ahead } = setUp();
    display.appendMessage('x'.repeat(100), 0.05);
    await play(1);
    display.abort();
    const before = typed();
    await play(1);
    expect(typed()).toBe(before);
    expect(typed().length + ahead().length).toBe(100);
    expect(vi.getTimerCount()).toBe(0);
    display.dispose();
  });
});

it('a message after an interrupted one follows what was typed of it, without the rest', async () => {
  const { display, typed, ahead } = setUp();
  display.appendMessage('Standby for repairs', 0.1);
  await play(0.75);
  display.abort();
  const before = typed();
  expect(before).toBe('Standby');
  display.appendMessage(' aborted', 0.1);
  expect(typed() + ahead()).toBe('Standby aborted');
  await play(2);
  expect([typed(), ahead()]).toEqual(['Standby aborted', '']);
  display.dispose();
});

it('a text of the same length can take the place of the whole one while it is typed', async () => {
  const { display, typed, ahead } = setUp();
  display.reserve('One\ntwo. Three\nfour.');
  display.appendMessage('One\ntwo.', 0.05);
  await play(2);
  display.appendMessage(' Three\nfour.', 0.05);
  await play(0.37);
  const { length } = typed();
  display.replace('One two. Three four.');
  expect(typed() + ahead()).toBe('One two. Three four.');
  expect(typed()).toHaveLength(length);
  await play(2);
  expect(typed()).toBe('One two. Three four.');
  display.dispose();
});

it('the cursor blinks after the end, beside the text and not as a part of it', async () => {
  const { display, box, cursorIsShown } = setUp();
  display.appendMessage('Hi', 0.05);
  await play(0.1);
  expect(cursorIsShown()).toBe(false);
  await play(0.2);
  const seen = new Set<boolean>();
  for (let i = 0; i < 20; i++) {
    seen.add(cursorIsShown());
    await play(0.05);
  }
  expect(seen).toEqual(new Set([true, false]));
  const cursor = box.all().find((e) => e.textContent === '_')!;
  expect(cursor.style.cssText).toContain('position:absolute');
  display.abort();
  expect(cursorIsShown()).toBe(false);
  display.dispose();
});
