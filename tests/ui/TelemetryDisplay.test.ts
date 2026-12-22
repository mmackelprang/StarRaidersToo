import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AudioManager } from '@/audio/AudioManager';
import { TelemetryDisplay } from '@/ui/TelemetryDisplay';
import { FakeElement, fakeEvent } from '../helpers/dom';
import { stubPage } from '../helpers/game';

beforeEach(() => { stubPage(); });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('a text that is too long moves up while it is typed, unless the player scrolled back', async () => {
  const page = new FakeElement();
  const display = new TelemetryDisplay(page.asHtml(), new AudioManager());
  const [box] = page.children;
  const scrollTo = (top: number) => {
    box.scrollTop = top;
    box.dispatchEvent(fakeEvent('scroll'));
  };
  /** The next letter makes the text this high */
  const type = async (height: number) => {
    box.scrollHeight = height;
    await vi.advanceTimersByTimeAsync(100);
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
