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
  },
});
