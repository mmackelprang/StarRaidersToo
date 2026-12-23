import { it, expect, afterEach, vi } from 'vitest';
import { HelpOverlay } from '@/ui/HelpOverlay';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

afterEach(() => { vi.unstubAllGlobals(); });

it('says what the keys do under the setting of the moment, as with a flight stick or inverted', () => {
  stubBrowser();
  const parent = new FakeElement();
  let inverted = false;
  const help = new HelpOverlay(parent.asHtml(), () => inverted);
  const [box] = parent.children;
  help.toggle();
  expect(box.textContent).toMatch(/W \/ \u2191 +Look down\n +S \/ \u2193 +Look up\n/);
  expect(box.textContent).toMatch(/P +Pause Game\n/);
  help.toggle();
  inverted = true;
  help.toggle();
  expect(box.textContent).toMatch(/W \/ \u2191 +Look up\n +S \/ \u2193 +Look down\n/);
  help.dispose();
});

it('takes the pointer only while it is too long for the window and has to scroll', () => {
  stubBrowser();
  const parent = new FakeElement();
  const help = new HelpOverlay(parent.asHtml(), () => false);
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
