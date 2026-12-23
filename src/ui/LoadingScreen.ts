/** What the player sees instead of a black screen while the game waits for files: LOADING 12 / 75 */

export class LoadingScreen {
  private sign: HTMLDivElement;

  constructor(parentElement: HTMLElement) {
    this.sign = document.createElement('div');
    this.sign.className = 'loading-screen';
    Object.assign(this.sign.style, {
      position: 'absolute',
      top: '0',
      left: '0',
      width: '100%',
      height: '100%',
      display: 'none',
      alignItems: 'center',
      justifyContent: 'center',
      background: '#000',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: '18px',
      letterSpacing: '3px',
      zIndex: '100',
    });
    parentElement.appendChild(this.sign);
  }

  /** Visible only while something is still to come. Its form is that of Progress */
  update(done: number, total: number): void {
    this.sign.textContent = `LOADING ${done} / ${total}`;
    this.sign.style.display = done < total ? 'flex' : 'none';
  }

  dispose(): void {
    this.sign.remove();
  }
}
