/** What the player sees instead of a game that cannot start. A click, a tap or Enter leads back to the menu */

import { onAnyPress } from '@/input/AnyPress';

/** Until the screen has faded in */
const GUARD_SECONDS = 1;

export class FailureNotice {
  private readonly container: HTMLDivElement;
  private readonly text: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  /** While it is shown and nobody has left it */
  private presses: AbortController | null = null;

  constructor(parent: HTMLElement, private readonly onLeave: () => void) {
    this.container = document.createElement('div');
    this.container.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;' +
      'padding:0 calc(var(--screen-side) + var(--safe-right)) 0 calc(var(--screen-side) + var(--safe-left));' +
      'display:none;flex-direction:column;align-items:center;justify-content:center;gap:4vh;' +
      'background:#000;z-index:100;font-family:"Courier New",monospace;text-align:center;';

    this.text = document.createElement('div');
    this.text.className = 'failure-text';
    this.text.setAttribute('role', 'alert');
    this.text.style.cssText = 'color:#0ff;font-size:max(18px,1.8vw);line-height:1.5;max-width:40em;';
    this.container.appendChild(this.text);

    this.hint = document.createElement('div');
    this.hint.className = 'continue-hint';
    this.hint.style.cssText = 'color:#8f8;font-size:max(14px,1.2vw);';
    this.container.appendChild(this.hint);

    parent.appendChild(this.container);
  }

  show(message: string): void {
    this.text.textContent = message;
    this.hint.textContent = `${window.matchMedia('(pointer: coarse)').matches ? 'TAP' : 'ENTER OR CLICK'} TO RETURN TO THE MENU`;
    this.container.style.display = 'flex';
    this.presses?.abort();
    this.presses = new AbortController();
    onAnyPress(() => {
      this.presses?.abort();
      this.onLeave();
    }, this.presses.signal, GUARD_SECONDS);
  }

  hide(): void {
    this.presses?.abort();
    this.presses = null;
    this.container.style.display = 'none';
    this.text.textContent = '';
  }
}
