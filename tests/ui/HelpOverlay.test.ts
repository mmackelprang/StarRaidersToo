import { it, expect, afterEach, vi } from 'vitest';
import { HelpOverlay } from '@/ui/HelpOverlay';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

afterEach(() => { vi.unstubAllGlobals(); });

it('the help says what W, S and P do', () => {
  stubBrowser();
  const parent = new FakeElement();
  new HelpOverlay(parent.asHtml());
  const text = parent.children[0].textContent;
  expect(text).toMatch(/W \/ \u2191 +Look up\n/);
  expect(text).toMatch(/P +Pause Game\n/);
  expect(text).toMatch(/S \/ \u2193 +Look down\n/);
});

it('takes the pointer only while it is too long for the window and has to scroll', () => {
  stubBrowser();
  const parent = new FakeElement();
  const help = new HelpOverlay(parent.asHtml());
  const [box] = parent.children;
  Object.assign(box, { scrollHeight: 500, clientHeight: 500 });
  help.toggle();
  expect(box.style.pointerEvents).toBe('none');
  box.clientHeight = 300;
  window.dispatchEvent(fakeEvent('resize'));
  expect(box.style.pointerEvents).toBe('auto');
  box.clientHeight = 500;
  help.toggle();
  help.toggle();
  expect(box.style.pointerEvents).toBe('none');
  help.dispose();
  box.clientHeight = 300;
  window.dispatchEvent(fakeEvent('resize'));
  expect(box.style.pointerEvents).toBe('none');
});
