import { describe, it, expect, afterEach, vi } from 'vitest';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { createScene } from '@/scene/SceneSetup';
import { fakeEvent, stubBrowser } from '../helpers/dom';

vi.mock('@babylonjs/core/Engines/engine', async () => (await import('../helpers/engine')).fakeEngineModule());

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

  it('has a table of reflections from the start, so that Babylon.js does not decode its own later', () => {
    stubBrowser();
    const { scene, dispose } = createScene({} as HTMLCanvasElement);
    const table = scene.environmentBRDFTexture;
    expect(table?.name).toBe('reflectionTable');
    expect(new PBRMaterial('hull', scene).environmentBRDFTexture === table).toBe(true);
    dispose();
  });
});
