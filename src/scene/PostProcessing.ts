/**
 * The blur during a warp. iOS: motionBlurIntensity of the forward camera.
 *
 * A CSS filter on the picture, whichever camera draws it. The HUD is not part of the picture and stays sharp.
 * MotionBlurPostProcess of Babylon.js does not help here: its cheap mode sees only movements of the camera, which
 * stands still while the tunnel rushes past, and the other needs a second picture of all speeds and shows next to nothing.
 */

/** So little that the lines of the tunnel can still be told apart */
const BLUR = 'blur(1px)';

export class PostProcessing {
  constructor(private readonly canvas: HTMLCanvasElement) {}

  enableMotionBlur(): void {
    this.canvas.style.filter = BLUR;
  }

  disableMotionBlur(): void {
    this.canvas.style.filter = '';
  }

  dispose(): void {
    this.disableMotionBlur();
  }
}
