/**
 * The player's guide over the game or the menu, so that neither has to go away for it. It is the same page that can be
 * opened by itself, guide.html, and it stays loaded: whoever comes back to it finds the place where they were.
 *
 * The button to go back belongs to the game and not to the page, so it is there even if the page did not load.
 */

import { ACTION_KEYS } from '@/input/Controls';
import { createGameButton } from '@/ui/GameButton';

/** The page sends it to go back, because it has the keyboard while it is open */
export const CLOSE_GUIDE = 'star-raiders:close-guide';

export class GuideOverlay {
  private readonly container: HTMLDivElement;
  private readonly frame: HTMLIFrameElement;
  private isOpen = false;
  /** The browser has been asked to go back, and has not done it yet */
  private isClosing = false;

  constructor(parent: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'guide-overlay';
    this.container.style.display = 'none';

    const back = createGameButton('BACK TO GAME');
    Object.assign(back.style, { padding: '0 16px', fontSize: '16px', fontWeight: 'bold' });
    back.addEventListener('click', () => this.close());
    this.frame = document.createElement('iframe');
    this.frame.title = 'How to play';
    this.container.append(back, this.frame);
    parent.appendChild(this.container);

    window.addEventListener('message', (e) => {
      if (e.source === this.frame.contentWindow && e.data === CLOSE_GUIDE) this.close();
    });
    // The back button of a phone leads back to the game, and not out of it
    window.addEventListener('popstate', () => this.hide());
    // Before the game hears them, for as long as the page has not taken the keyboard
    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      e.stopImmediatePropagation();
      if (!isCloseKey(e)) return;
      e.preventDefault();
      if (!e.repeat) this.close();
    }, { capture: true });
  }

  open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    if (!this.frame.src) this.frame.src = 'guide.html';
    this.container.style.display = 'flex';
    history.pushState(null, '');
    this.frame.focus();
  }

  close(): void {
    if (!this.isOpen || this.isClosing) return;
    this.isClosing = true;
    history.back();
  }

  private hide(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.isClosing = false;
    this.container.style.display = 'none';
    window.focus(); // Or the page would keep the keyboard
  }
}

export function isCloseKey({ code }: Pick<KeyboardEvent, 'code'>): boolean {
  return code === 'Escape' || (ACTION_KEYS.guide.codes as readonly string[]).includes(code);
}
