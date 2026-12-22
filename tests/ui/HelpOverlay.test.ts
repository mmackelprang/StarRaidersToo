import { it, expect, afterEach, vi } from 'vitest';
import { HelpOverlay } from '@/ui/HelpOverlay';
import { FakeElement, stubBrowser } from '../helpers/dom';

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
