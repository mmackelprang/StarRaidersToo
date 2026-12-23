import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { onAnyPress } from '@/input/AnyPress';
import { fakeEvent } from '../helpers/dom';
import { stubPage } from '../helpers/game';

let window: EventTarget;
let end: AbortController;
beforeEach(() => {
  window = stubPage();
  end = new AbortController();
});
afterEach(() => {
  end.abort();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const send = (type: string, fields: object = {}) => {
  const event = fakeEvent(type, fields);
  window.dispatchEvent(event);
  return event;
};
const down = (pointerId = 1) => send('pointerdown', { button: 0, pointerId });
const click = (pointerId = 1) => send('click', { pointerId });
const enter = (fields: object = {}) => send('keydown', { code: 'Enter', repeat: false, ...fields });

function listen(guardSeconds?: number) {
  const act = vi.fn();
  onAnyPress(act, end.signal, guardSeconds);
  return act;
}

it('a click, a tap and both Enter keys count, each once', () => {
  const act = listen();
  down();
  expect(act).toHaveBeenCalledTimes(0);
  click();
  expect(act).toHaveBeenCalledTimes(1);
  enter();
  expect(act).toHaveBeenCalledTimes(2);
  enter({ code: 'NumpadEnter' });
  expect(act).toHaveBeenCalledTimes(3);
  send('keydown', { code: 'Space' });
  expect(act).toHaveBeenCalledTimes(3);
});

it('Enter does not press the button that has the focus as well, nor does a held one', () => {
  const act = listen();
  expect(enter().defaultPrevented).toBe(true);
  expect(enter({ repeat: true }).defaultPrevented).toBe(true);
  expect(act).toHaveBeenCalledTimes(1);
});

it('a press that began before does not count', () => {
  down();
  const act = listen();
  click();
  enter({ repeat: true });
  expect(act).not.toHaveBeenCalled();
});

it('a finger that scrolls does not count, nor the click a key makes of a button', () => {
  const act = listen();
  down();
  send('pointercancel', { pointerId: 1 });
  click();
  down(); // And leaves the page before it is lifted
  send('keydown', { code: 'Space' });
  click(-1); // So browsers mark the click of a key
  send('click'); // Or not
  expect(act).not.toHaveBeenCalled();
});

it('each finger counts for itself, whatever another one does', async () => {
  const act = listen(0.5);
  down(1); // Too early
  await vi.advanceTimersByTimeAsync(600);
  down(2);
  click(1);
  expect(act).toHaveBeenCalledTimes(0);
  down(3);
  send('pointercancel', { pointerId: 3 });
  click(2);
  expect(act).toHaveBeenCalledTimes(1);
  click(3);
  expect(act).toHaveBeenCalledTimes(1);
});

it('a click counts too in a browser that does not say of which finger it is', () => {
  const act = listen();
  down();
  send('click');
  send('click');
  expect(act).toHaveBeenCalledTimes(1);
});

it.each(['ctrlKey', 'altKey', 'metaKey'])('Enter with %s is not for the game', (modifier) => {
  const act = listen();
  expect(enter({ [modifier]: true }).defaultPrevented).toBe(false);
  expect(act).not.toHaveBeenCalled();
});

it('presses that begin in the first half second do not count when asked so', async () => {
  const act = listen(0.5);
  await vi.advanceTimersByTimeAsync(450);
  down();
  enter();
  await vi.advanceTimersByTimeAsync(100);
  click();
  expect(act).not.toHaveBeenCalled();
  down();
  click();
  expect(act).toHaveBeenCalledTimes(1);
});

it('the press that brings the player back to a hidden tab does not count', async () => {
  const act = listen();
  Object.assign(document, { hidden: true });
  document.dispatchEvent(new Event('visibilitychange'));
  enter();
  await vi.advanceTimersByTimeAsync(5000);
  Object.assign(document, { hidden: false });
  document.dispatchEvent(new Event('visibilitychange'));
  down();
  click();
  expect(act).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(600);
  enter();
  expect(act).toHaveBeenCalledTimes(1);
});

it('hears nothing after its end', () => {
  const act = listen();
  down();
  end.abort();
  click();
  enter();
  expect(act).not.toHaveBeenCalled();
});
