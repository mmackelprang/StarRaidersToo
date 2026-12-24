/** The word PAUSED, above everything else on the screen, and the way to the player's guide */

import { createGameButton } from '@/ui/GameButton';

export class PauseOverlay {
  private sign: HTMLDivElement;
  private guide: HTMLButtonElement;

  constructor(parentElement: HTMLElement, onGuide: () => void) {
    this.sign = document.createElement('div');
    this.sign.className = 'pause-overlay';
    this.sign.textContent = 'PAUSED';
    Object.assign(this.sign.style, {
      position: 'absolute',
      top: 'calc(6px + var(--safe-top))', // Not over the help or the map in a low window
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'none',
      padding: '4px 20px',
      background: '#000',
      border: '1px solid #0f0',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: '18px',
      letterSpacing: '6px',
      pointerEvents: 'none',
      zIndex: '60',
    });
    parentElement.appendChild(this.sign);

    this.guide = createGameButton('HOW TO PLAY');
    this.guide.className = 'pause-guide';
    Object.assign(this.guide.style, { display: 'none', padding: '0 12px' });
    this.guide.addEventListener('click', onGuide);
    parentElement.appendChild(this.guide);
  }

  /** Over the map there is no room for the button */
  setVisible(visible: boolean, overMap = false): void {
    this.sign.style.display = visible ? 'block' : 'none';
    this.guide.style.display = visible && !overMap ? 'block' : 'none';
  }

  dispose(): void {
    this.sign.remove();
    this.guide.remove();
  }
}
