/**
 * Steering: combines joystick, keys and gamepad stick.
 * Feeds xThrust/yThrust to the SectorObjectsNode for ship rotation.
 *
 * WASD and the arrow keys steer (not in the original game). KeyBindings has the other keys.
 *
 * Uses e.code (physical key position) instead of e.key so that an active IME
 * on Windows (where e.key becomes "Process" for character keys) cannot break WASD.
 */

import { JoystickController } from '@/input/JoystickController';

/** xThrust is pitch, up positive. yThrust is yaw, right positive */
export interface Thrust {
  xThrust: number;
  yThrust: number;
}

export class InputManager {
  private joystick: JoystickController;
  private codesDown = new Set<string>();
  private listeners = new AbortController();
  /** Turns the pitch around, whatever device it comes from */
  invertedAxis = false;

  /** Keyboard thrust magnitude (matches joystick feel) */
  private static readonly KB_THRUST = 0.008;

  constructor(parentElement: HTMLElement) {
    this.joystick = new JoystickController(parentElement);

    const { signal } = this.listeners;
    window.addEventListener('keydown', (e) => this.codesDown.add(e.code), { signal });
    window.addEventListener('keyup', (e) => this.codesDown.delete(e.code), { signal });
    window.addEventListener('blur', () => this.codesDown.clear(), { signal });
  }

  /**
   * Get current input state. Called every frame.
   * Adds joystick, keys and the stick of the gamepad.
   */
  getInput(gamepad: Thrust = { xThrust: 0, yThrust: 0 }): Thrust {
    let { xThrust, yThrust } = gamepad;

    if (this.joystick.displacement > 0) {
      xThrust += this.joystick.xThrust;
      yThrust += this.joystick.yThrust;
    }

    // Keyboard input (additive) — uses e.code for IME resilience
    if (this.codesDown.has('KeyW') || this.codesDown.has('ArrowUp')) {
      xThrust += InputManager.KB_THRUST;
    }
    if (this.codesDown.has('KeyS') || this.codesDown.has('ArrowDown')) {
      xThrust -= InputManager.KB_THRUST;
    }
    if (this.codesDown.has('KeyA') || this.codesDown.has('ArrowLeft')) {
      yThrust -= InputManager.KB_THRUST;
    }
    if (this.codesDown.has('KeyD') || this.codesDown.has('ArrowRight')) {
      yThrust += InputManager.KB_THRUST;
    }

    return { xThrust: this.invertedAxis ? 0 - xThrust : xThrust, yThrust };
  }

  get joystickController(): JoystickController {
    return this.joystick;
  }

  /** Hide touch joystick (when gamepad connects) */
  hideJoystick(): void {
    this.joystick.hide();
  }

  /** Show touch joystick (when gamepad disconnects) */
  showJoystick(): void {
    this.joystick.show();
  }

  dispose(): void {
    this.listeners.abort();
    this.codesDown.clear();
    this.joystick.dispose();
  }
}
