/**
 * Buttons for a player without keys. iOS: commandStack and speedStack in ZylonGameViewController.
 *
 * They only call Commands, which decides what is possible and what is heard. Game says when they are shown.
 * layout.css keeps messages and readouts out of their way.
 */

import type { Commands } from '@/input/Commands';
import { TOUCH_BUTTONS } from '@/input/Controls';
import { createGameButton } from '@/ui/GameButton';

export type TouchCommands = Pick<Commands,
  'fire' | 'toggleShields' | 'toggleView' | 'toggleMap' | 'toggleTactical' | 'changeSpeed' | 'togglePause'>;

/** A click so soon after a touch was made by that touch */
const SAME_TOUCH_MS = 1000;
const BACKGROUND = 'rgba(0, 34, 0, 0.6)';
const PRESSED = 'rgba(0, 170, 0, 0.6)';

export class TouchControls {
  private readonly flight: HTMLDivElement;
  private readonly pause: HTMLButtonElement;
  private readonly buttons: HTMLButtonElement[] = [];

  constructor(parent: HTMLElement, commands: TouchCommands) {
    this.flight = document.createElement('div');
    this.flight.className = 'touch-controls';
    Object.assign(this.flight.style, {
      position: 'absolute',
      right: 'calc(10px + var(--safe-right))',
      bottom: 'calc(34px + var(--safe-bottom))', // Above the HUD line
      display: 'none',
      gridTemplateColumns: 'var(--touch-columns)', // As wide as the joystick leaves them on a narrow screen
      gridTemplateRows: 'repeat(3, 56px)',
      gap: '8px var(--touch-column-gap)',
      pointerEvents: 'none', // Between the buttons
      zIndex: '26',
    });

    // [button, column, row, what it does]
    const buttons: [{ text: string; name: string }, string, string, () => void][] = [
      [TOUCH_BUTTONS.map, '1', '1', () => commands.toggleMap()],
      [TOUCH_BUTTONS.tactical, '2', '1', () => commands.toggleTactical()],
      [TOUCH_BUTTONS.view, '3', '1', () => commands.toggleView()],
      [TOUCH_BUTTONS.shields, '1', '2 / span 2', () => commands.toggleShields()],
      [TOUCH_BUTTONS.faster, '2', '2', () => commands.changeSpeed(1)],
      [TOUCH_BUTTONS.slower, '2', '3', () => commands.changeSpeed(-1)],
      [TOUCH_BUTTONS.fire, '3', '2 / span 2', () => commands.fire()],
    ];
    for (const [{ text, name }, gridColumn, gridRow, press] of buttons) {
      const button = this.createButton(text, press);
      button.setAttribute('aria-label', name);
      Object.assign(button.style, { gridColumn, gridRow, padding: '0' });
      this.flight.appendChild(button);
    }
    parent.appendChild(this.flight);

    this.pause = this.createButton(TOUCH_BUTTONS.pause.text, () => commands.togglePause());
    Object.assign(this.pause.style, {
      position: 'absolute',
      top: 'calc(8px + var(--safe-top))',
      left: 'calc(var(--pause-left) + var(--safe-left))',
      width: '74px',
      fontSize: '14px', // RESUME is a text of the pause screen, not a label in flight
      display: 'none',
      zIndex: '61', // Above map, help and the word PAUSED
    });
    parent.appendChild(this.pause);
  }

  /**
   * It presses when the finger comes down. A click would be too late for FIRE, and browsers make none while
   * another finger is on the joystick. What happens to the finger afterwards does not matter.
   */
  private createButton(text: string, press: () => void): HTMLButtonElement {
    const button = createGameButton(text, '#0f0', BACKGROUND);
    button.style.pointerEvents = 'auto';
    let touchedAt = -Infinity;

    button.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      touchedAt = e.timeStamp;
      button.style.background = PRESSED;
      press();
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      button.addEventListener(type, () => { button.style.background = BACKGROUND; });
    }
    // Or the browser makes a click of the touch, which would hit what is under the finger by then, such as the open map
    button.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    // Of a screen reader. The click of a mouse is counted in `detail`
    button.addEventListener('click', (e) => {
      if (e.detail === 0 && e.timeStamp - touchedAt > SAME_TOUCH_MS) press();
    });
    this.buttons.push(button);
    return button;
  }

  /** The buttons for flying. PAUSE is on its own */
  show(): void {
    this.flight.style.display = 'grid';
  }

  hide(): void {
    this.flight.style.display = 'none';
    // The browser need not tell a hidden button that the finger is gone
    for (const button of this.buttons) button.style.background = BACKGROUND;
  }

  setPause(shown: boolean, paused: boolean): void {
    this.pause.style.display = shown ? 'block' : 'none';
    this.pause.textContent = paused ? 'RESUME' : TOUCH_BUTTONS.pause.text;
  }

  dispose(): void {
    this.flight.remove();
    this.pause.remove();
  }
}
