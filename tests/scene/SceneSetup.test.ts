import { describe, it, expect, afterEach, vi } from 'vitest';
import { createScene } from '@/scene/SceneSetup';
import { fakeEvent, stubBrowser } from '../helpers/dom';

vi.mock('@babylonjs/core/Engines/engine', async () => {
  const { NullEngine } = await import('@babylonjs/core/Engines/nullEngine');
  return { Engine: class extends NullEngine { constructor() { super(); } } };
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('createScene', () => {
  it('follows the size of the window, until it is disposed', () => {
    const window = stubBrowser();
    const context = createScene({} as HTMLCanvasElement);
    const resize = vi.spyOn(context.engine, 'resize').mockImplementation(() => {});
    window.dispatchEvent(fakeEvent('resize'));
    expect(resize).toHaveBeenCalledOnce();
    context.dispose();
    window.dispatchEvent(fakeEvent('resize'));
    expect(resize).toHaveBeenCalledOnce();
    expect(context.scene.isDisposed).toBe(true);
    expect(context.engine.isDisposed).toBe(true);
  });
});
