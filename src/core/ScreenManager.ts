/**
 * Screen transition manager — manages flow between menu, prologue, game, game over.
 * Equivalent to iOS storyboard segues with programmatic alpha fade transitions.
 *
 * Flow: MainMenu → Prologue (optional) → Game → GameOver → MainMenu
 */

export type ScreenName = 'mainMenu' | 'prologue' | 'game' | 'gameOver';

export interface Screen {
  show(): void;
  hide(): void;
  dispose(): void;
}

/** Default fade duration in seconds */
const FADE_DURATION = 1.0;

export class ScreenManager {
  private overlay: HTMLDivElement;
  private screens = new Map<ScreenName, Screen>();
  private currentScreen: ScreenName | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** The old screen fades out. The new one is not there yet */
  private isLeaving = false;

  constructor(private parent: HTMLElement) {
    // Full-screen fade overlay
    this.overlay = document.createElement('div');
    this.overlay.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;' +
      'background:#000;opacity:0;pointer-events:none;z-index:200;' +
      'transition:opacity 1s ease;';
    parent.appendChild(this.overlay);
  }

  registerScreen(name: ScreenName, screen: Screen): void {
    this.screens.set(name, screen);
  }

  /**
   * Transition to a new screen with a fade-to-black effect. It may begin while the last one still fades in,
   * but one that is on its way is not replaced: a held Enter key presses START GAME many times
   */
  transitionTo(name: ScreenName, fadeDuration = FADE_DURATION): void {
    if (this.isLeaving) return;
    this.isLeaving = true;
    clearTimeout(this.timer);
    this.overlay.style.transition = `opacity ${fadeDuration}s ease`;
    this.overlay.style.opacity = '1';
    this.overlay.style.pointerEvents = 'all';

    this.timer = setTimeout(() => {
      this.isLeaving = false;
      this.showImmediate(name);

      // Fade back in
      this.overlay.style.opacity = '0';
      this.timer = setTimeout(() => { this.overlay.style.pointerEvents = 'none'; }, fadeDuration * 1000);
    }, fadeDuration * 1000);
  }

  /** Immediately show a screen without fade */
  showImmediate(name: ScreenName): void {
    if (this.currentScreen) {
      const current = this.screens.get(this.currentScreen);
      current?.hide();
    }
    const next = this.screens.get(name);
    next?.show();
    this.currentScreen = name;
  }

  /** The player still sees `current`, but it is on its way out */
  get isChanging(): boolean {
    return this.isLeaving;
  }

  get current(): ScreenName | null {
    return this.currentScreen;
  }

  dispose(): void {
    clearTimeout(this.timer);
    this.screens.forEach((screen) => screen.dispose());
    this.screens.clear();
    this.overlay.remove();
  }
}
