/**
 * Steering: combines joystick, keys and gamepad stick.
 * Feeds xThrust/yThrust to the SectorObjectsNode for ship rotation.
 *
 * WASD and the arrow keys steer (not in the original game). KeyBindings has the other keys.
 *
 * Uses e.code (physical key position) instead of e.key so that an active IME
 * on Windows (where e.key becomes "Process" for character keys) cannot break WASD.
 */

import { STEERING_KEYS } from '@/input/Controls';
import { JoystickController } from '@/input/JoystickController';
import { createShortcutFilter } from '@/input/Modifiers';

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
    const isShortcut = createShortcutFilter();
    window.addEventListener('keydown', (e) => {
      // macOS does not tell that a key comes up while Cmd is down. One that is still held afterwards repeats
      const belongsToBrowser = isShortcut(e);
      if (e.key === 'Meta') this.codesDown.clear();
      else if (!belongsToBrowser) this.codesDown.add(e.code);
    }, { signal });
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
    if (this.isDown('forward')) {
      xThrust += InputManager.KB_THRUST;
    }
    if (this.isDown('back')) {
      xThrust -= InputManager.KB_THRUST;
    }
    if (this.isDown('left')) {
      yThrust -= InputManager.KB_THRUST;
    }
    if (this.isDown('right')) {
      yThrust += InputManager.KB_THRUST;
    }

    return { xThrust: this.invertedAxis ? 0 - xThrust : xThrust, yThrust };
  }

  private isDown(direction: keyof typeof STEERING_KEYS): boolean {
    return STEERING_KEYS[direction].codes.some((code) => this.codesDown.has(code));
  }

  /** For when others keep the keyboard events to themselves, so that a key could come up unheard. One still held repeats */
  releaseKeys(): void {
    this.codesDown.clear();
  }

  /** Not the keys: in a pause this still hears when they come up */
  releaseJoystick(): void {
    this.joystick.release();
  }

  /** Lets go of it too */
  hideJoystick(): void {
    this.joystick.hide();
  }

  showJoystick(): void {
    this.joystick.show();
  }

  dispose(): void {
    this.listeners.abort();
    this.codesDown.clear();
    this.joystick.dispose();
  }
}
