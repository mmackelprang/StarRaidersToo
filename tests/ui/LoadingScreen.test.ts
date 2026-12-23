import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LoadingScreen } from '@/ui/LoadingScreen';
import { FakeElement, stubBrowser } from '../helpers/dom';

beforeEach(() => { stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

it('shows how far the loading is, and only while there is something to wait for', () => {
  const page = new FakeElement();
  const screen = new LoadingScreen(page.asHtml());
  const [sign] = page.children;
  expect(sign.style.display).toBe('none');
  screen.update(75, 75);
  expect(sign.style.display).toBe('none');
  screen.update(12, 75);
  expect(sign.style.display).not.toBe('none');
  expect(sign.textContent).toBe('LOADING 12 / 75');
  screen.update(75, 75);
  expect(sign.style.display).toBe('none');
});
