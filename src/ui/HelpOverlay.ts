/**
 * Help overlay — shows keybindings and controls.
 * Toggle with 'H' key.
 */

export class HelpOverlay {
  private container: HTMLDivElement;
  private _visible = false;
  private readonly listeners = new AbortController();

  constructor(parentElement: HTMLElement) {
    this.container = document.createElement('div');
    this.container.className = 'help-overlay';
    Object.assign(this.container.style, {
      position: 'absolute',
      top: '50%',
      left: '50%',
      transform: 'translate(-50%, -50%)',
      display: 'none',
      // Below PAUSE and PAUSED. In a low window it scrolls
      maxHeight: 'calc(100% - 120px - var(--safe-top) - var(--safe-bottom))',
      overflowY: 'auto',
      touchAction: 'pan-y',
      padding: '20px 28px',
      background: 'rgba(0, 0, 0, var(--help-cover))',
      border: '1px solid #0a0',
      color: '#0f0',
      fontFamily: 'monospace',
      fontSize: 'max(var(--text-min), 13px)',
      whiteSpace: 'pre',
      lineHeight: '1.6',
      zIndex: '52', // Above the map, because H works there too
    });

    this.container.textContent =
      '         \u2500\u2500 CONTROLS \u2500\u2500\n' +
      '\n' +
      '  W / \u2191        Look up\n' +
      '  S / \u2193        Look down\n' +
      '  A / \u2190        Rotate Left\n' +
      '  D / \u2192        Rotate Right\n' +
      '  SPACE        Fire Torpedo\n' +
      '  0-9          Set Speed\n' +
      '  + / -        Speed Up / Down\n' +
      '  F            Toggle Shields\n' +
      '  V            Toggle Fore/Aft View\n' +
      '  G            Galactic Map\n' +
      '  T            Tactical Display\n' +
      '  P            Pause Game\n' +
      '  H            This Help Screen\n' +
      '  F10          Object Viewer\n' +
      '\n' +
      '       \u2500\u2500 GALACTIC MAP \u2500\u2500\n' +
      '\n' +
      '  \u2190 / \u2192        Prev / Next Sector\n' +
      '  \u2191 / \u2193        Up / Down Row\n' +
      '  ENTER        Engage Warp';

    parentElement.appendChild(this.container);
    window.addEventListener('resize', () => this.fit(), { signal: this.listeners.signal });
  }

  get visible(): boolean {
    return this._visible;
  }

  toggle(): void {
    this._visible = !this._visible;
    this.container.style.display = this._visible ? 'block' : 'none';
    this.fit();
  }

  /** It takes mouse and fingers only to scroll. Otherwise they belong to the map under it */
  private fit(): void {
    const { scrollHeight, clientHeight } = this.container;
    this.container.style.pointerEvents = scrollHeight > clientHeight ? 'auto' : 'none';
  }

  show(): void {
    this._visible = true;
    this.container.style.display = 'block';
    this.fit();
  }

  hide(): void {
    this._visible = false;
    this.container.style.display = 'none';
  }

  dispose(): void {
    this.listeners.abort();
    this.container.remove();
  }
}
