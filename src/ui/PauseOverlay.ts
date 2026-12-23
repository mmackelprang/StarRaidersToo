/** The word PAUSED, above everything else on the screen */

export class PauseOverlay {
  private sign: HTMLDivElement;

  constructor(parentElement: HTMLElement) {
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
  }

  setVisible(visible: boolean): void {
    this.sign.style.display = visible ? 'block' : 'none';
  }

  dispose(): void {
    this.sign.remove();
  }
}
