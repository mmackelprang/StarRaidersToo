/**
 * Gamepad controller input via the Gamepad API.
 * Ported from processGameControllerInput() in UtilityFunctions.swift. As there, it has no button for speed, target, warp or
 * tactical display.
 *
 * The left stick steers (÷40). Controls has the buttons. Pause is not on iOS.
 *
 * Game hides joystick and touch buttons while a gamepad is connected.
 */

import type { Commands } from '@/input/Commands';
import { GAMEPAD_BUTTONS } from '@/input/Controls';

/** Gamepad axis scaling factor (matches iOS leftThumbstick ÷ 40) */
const GAMEPAD_STICK_DIVISOR = 40;

/** Below this the stick counts as centred */
const DEADZONE = 0.1;

export type GamepadCommands = Pick<Commands, 'fire' | 'toggleShields' | 'toggleView' | 'toggleMap' | 'togglePause'>;

export class GamepadController {
  private connected: boolean;
  private prevButtons = new Map<number, boolean>();
  private onConnectCallback: (() => void) | null = null;
  private onDisconnectCallback: (() => void) | null = null;
  private listeners = new AbortController();

  constructor(private readonly commands: GamepadCommands) {
    // The browser reports a gamepad once a page, so a second game must look for itself
    const gp = this.getGamepad();
    this.connected = gp !== null;
    // Pressed for the screen before, not for this game
    gp?.buttons.forEach(({ pressed }, index) => this.prevButtons.set(index, pressed));

    const { signal } = this.listeners;
    window.addEventListener('gamepadconnected', (e) => {
      if (e.gamepad.mapping === 'standard') {
        this.connected = true;
        this.onConnectCallback?.();
      }
    }, { signal });
    window.addEventListener('gamepaddisconnected', () => {
      if (this.getGamepad()) return; // It was another one
      this.connected = false;
      this.onDisconnectCallback?.();
    }, { signal });
  }

  get isConnected(): boolean {
    return this.connected;
  }

  /** Called at once if a gamepad is already connected */
  onConnect(cb: () => void): void {
    this.onConnectCallback = cb;
    if (this.connected) cb();
  }

  onDisconnect(cb: () => void): void {
    this.onDisconnectCallback = cb;
  }

  /** Get the current gamepad (if any) */
  private getGamepad(): Gamepad | null {
    try {
      // Missing in some browsers on plain http addresses, whatever the types say
      for (const gp of navigator.getGamepads?.() ?? []) {
        // While a browser tells of the end of one, it may still list it
        if (gp && gp.connected !== false && gp.mapping === 'standard') return gp;
      }
    } catch {
      // Forbidden, for example in a frame of another site
    }
    return null;
  }

  /**
   * Poll gamepad state. Call once in every frame, or a press is missed.
   * Returns the stick for steering, as InputManager does: xThrust is pitch, up positive, yThrust is yaw.
   */
  poll(): { xThrust: number; yThrust: number } {
    const gp = this.getGamepad();
    if (!gp) return { xThrust: 0, yThrust: 0 };

    // Process button presses (edge-triggered)
    const { commands } = this;
    this.checkButtons(gp, GAMEPAD_BUTTONS.fire, () => commands.fire());
    this.checkButtons(gp, GAMEPAD_BUTTONS.shields, () => commands.toggleShields());
    this.checkButtons(gp, GAMEPAD_BUTTONS.view, () => commands.toggleView());
    this.checkButtons(gp, GAMEPAD_BUTTONS.map, () => commands.toggleMap());
    this.checkButtons(gp, GAMEPAD_BUTTONS.pause, () => commands.togglePause());

    const thrust = (axis: number) => (Math.abs(axis) > DEADZONE ? axis / GAMEPAD_STICK_DIVISOR : 0);
    // The second axis is positive when the stick is pulled down
    return { xThrust: thrust(-(gp.axes[1] ?? 0)), yThrust: thrust(gp.axes[0] ?? 0) };
  }

  private checkButtons(gp: Gamepad, { buttons }: { readonly buttons: readonly number[] }, action: () => void): void {
    for (const index of buttons) this.checkButton(gp, index, action);
  }

  /** Edge-detect: fire action only on press, not hold */
  private checkButton(gp: Gamepad, index: number, action: () => void): void {
    const pressed = gp.buttons[index]?.pressed ?? false;
    const wasPressed = this.prevButtons.get(index) ?? false;

    if (pressed && !wasPressed) {
      action();
    }
    this.prevButtons.set(index, pressed);
  }

  dispose(): void {
    this.listeners.abort();
  }
}
