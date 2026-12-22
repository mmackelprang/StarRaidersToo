import { InternalTexture, InternalTextureSource } from '@babylonjs/core/Materials/Textures/internalTexture';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';

/** Takes the place of the module '@babylonjs/core/Engines/engine': an engine that draws nothing */
export const fakeEngineModule = () => ({
  Engine: class extends NullEngine {
    constructor(private readonly page: HTMLCanvasElement) {
      super();
    }
    override getRenderingCanvas(): HTMLCanvasElement {
      return this.page;
    }
    /** NullEngine has no pictures from numbers */
    override createRawTexture(pixels: ArrayBufferView | null, width: number, height: number): InternalTexture {
      const texture = new InternalTexture(this, InternalTextureSource.Raw);
      return Object.assign(texture, { isReady: true, width, height, _bufferView: pixels });
    }
    /** And no cubes */
    override createRawCubeTexture(sides: ArrayBufferView[] | null, size: number): InternalTexture {
      const texture = new InternalTexture(this, InternalTextureSource.CubeRaw);
      return Object.assign(texture, { isCube: true, isReady: true, width: size, height: size, _bufferViewArray: sides });
    }
  },
});
