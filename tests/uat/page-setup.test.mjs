import { it, expect, afterEach, vi } from 'vitest';
import { countListeners } from '../../uat/lib/page-setup.mjs';

afterEach(() => { vi.unstubAllGlobals(); });

it('counts the listeners that are still active, however the others were removed', () => {
  const window = new EventTarget();
  vi.stubGlobal('window', window);
  countListeners();
  const controller = new AbortController();
  const removed = () => {};
  window.addEventListener('keydown', () => {});
  window.addEventListener('keydown', removed);
  window.addEventListener('keydown', () => {}, { signal: controller.signal });
  expect(window.__listeners().keydown).toBe(3);
  window.removeEventListener('keydown', removed);
  controller.abort();
  expect(window.__listeners().keydown).toBe(1);
  window.addEventListener('keydown', () => {}, { signal: controller.signal }); // The browser ignores this one
  expect(window.__listeners().keydown).toBe(1);
  window.addEventListener('resize', () => {}, { once: true });
  expect(window.__listeners().resize).toBe(1);
  window.dispatchEvent(new Event('resize'));
  expect(window.__listeners().resize).toBe(0);
});
