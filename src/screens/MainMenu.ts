/**
 * Main menu screen — settings, credits, start button.
 * Ported from MainMenuViewController.swift.
 *
 * Displays cycling credits, difficulty selector, prologue toggle,
 * inverted axis toggle, and a START button. Every button beeps, and there is music.
 */

import type { AudioManager } from '@/audio/AudioManager';
import { MusicPlayer } from '@/audio/MusicPlayer';
import { Difficulty, GameSettings } from '@/core/types';
import { CreditsDisplay } from '@/ui/CreditsDisplay';
import type { Screen } from '@/core/ScreenManager';

/** iOS: setDifficulty() */
const DIFFICULTY_ORDER: Difficulty[] = [
  Difficulty.Novice,
  Difficulty.Pilot,
  Difficulty.Commander,
  Difficulty.Warrior,
  Difficulty.Lord,
];

/** Seconds in which the music fades when the game starts */
const MUSIC_FADE = 1.5;

export interface MainMenuCallbacks {
  onStartGame(): void;
  onSettingsChanged(settings: GameSettings): void;
  onGuide(): void;
}

export class MainMenu implements Screen {
  private container: HTMLDivElement;
  private creditsDisplay: CreditsDisplay;
  private settings: GameSettings;
  private callbacks: MainMenuCallbacks;
  private music: MusicPlayer;
  private difficultyButton!: HTMLButtonElement;
  private prologueButton!: HTMLButtonElement;
  private invertedButton!: HTMLButtonElement;
  /** A click waits for its beep. More clicks do not make it more beeps */
  private beepIsDue = false;

  constructor(
    parent: HTMLElement,
    settings: GameSettings,
    callbacks: MainMenuCallbacks,
    private readonly audioManager: AudioManager,
  ) {
    this.music = new MusicPlayer(audioManager);
    this.settings = { ...settings };
    this.callbacks = callbacks;

    this.container = document.createElement('div');
    this.container.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;' +
      'display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'background:#000;z-index:100;font-family:"Courier New",monospace;';

    this.buildUI();
    parent.appendChild(this.container);

    this.creditsDisplay = new CreditsDisplay(this.container);
    this.container.style.display = 'none';
  }

  private buildUI(): void {
    // Title
    const title = document.createElement('h1');
    title.className = 'menu-title';
    title.textContent = 'STAR RAIDERS TOO';
    title.style.cssText =
      'color:#0ff;font-size:max(var(--title-min),3vw);margin-bottom:2vh;text-shadow:0 0 10px #0ff;';
    this.container.appendChild(title);

    // Subtitle
    const subtitle = document.createElement('div');
    subtitle.className = 'menu-subtitle';
    subtitle.textContent = 'DEFEND THE ZYLON EMPIRE';
    subtitle.style.cssText = 'color:#8f8;font-size:max(var(--text-min),1.2vw);margin-bottom:4vh;';
    this.container.appendChild(subtitle);

    // Start button
    const startBtn = this.createButton('START GAME', () => {
      this.music.fadeOut(MUSIC_FADE);
      this.callbacks.onStartGame();
    });
    startBtn.style.fontSize = 'max(var(--start-min), 1.8vw)';
    startBtn.style.marginBottom = '3vh';
    startBtn.style.padding = '1vh 3vw';
    this.container.appendChild(startBtn);

    // Settings group
    const settingsGroup = document.createElement('div');
    settingsGroup.className = 'menu-settings';

    this.difficultyButton = this.createButton(
      this.difficultyLabel(),
      () => this.cycleDifficulty(),
    );
    settingsGroup.appendChild(this.difficultyButton);

    this.prologueButton = this.createButton(
      this.prologueLabel(),
      () => this.togglePrologue(),
    );
    settingsGroup.appendChild(this.prologueButton);

    this.invertedButton = this.createButton(
      this.invertedLabel(),
      () => this.toggleInverted(),
    );
    settingsGroup.appendChild(this.invertedButton);

    this.container.appendChild(settingsGroup);

    // A page of its own too, for whoever opens it in a new tab or sends the link to somebody
    const guide = document.createElement('a');
    guide.className = 'menu-guide';
    guide.href = 'guide.html';
    guide.textContent = 'HOW TO PLAY';
    guide.addEventListener('click', (e) => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault();
      this.callbacks.onGuide();
    });
    this.container.appendChild(guide);
  }

  private createButton(text: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.textContent = text;
    btn.style.cssText =
      'background:transparent;border:1px solid #0ff;color:#0ff;' +
      'font-family:"Courier New",monospace;font-size:max(var(--text-min),1.2vw);min-height:var(--button-min);' +
      'padding:0.5vh 2vw;cursor:pointer;min-width:20vw;' +
      'transition:background 0.2s;';
    // Not for a finger: it never leaves, and the button would stay lit
    btn.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') btn.style.background = 'rgba(0,255,255,0.15)';
    });
    btn.addEventListener('pointerleave', () => {
      btn.style.background = 'transparent';
    });
    btn.addEventListener('click', () => {
      // The first click of all allows sound, and the beep is ready a moment later
      this.beepIsDue = true;
      void this.audioManager.whenLoaded('beep').then(() => this.beepIfDue());
      onClick();
    });
    return btn;
  }

  private beepIfDue(): void {
    if (!this.beepIsDue) return;
    this.beepIsDue = false;
    this.audioManager.playOneShot('beep');
  }

  private difficultyLabel(): string {
    return `Difficulty: ${this.settings.difficulty}`;
  }

  private prologueLabel(): string {
    return this.settings.prologueEnabled ? 'PROLOGUE ON' : 'PROLOGUE OFF';
  }

  private invertedLabel(): string {
    return this.settings.invertedAxis ? 'INVERT AXIS ON' : 'INVERT AXIS OFF';
  }

  private cycleDifficulty(): void {
    const idx = DIFFICULTY_ORDER.indexOf(this.settings.difficulty);
    this.settings.difficulty = DIFFICULTY_ORDER[(idx + 1) % DIFFICULTY_ORDER.length];
    this.difficultyButton.textContent = this.difficultyLabel();
    this.callbacks.onSettingsChanged(this.settings);
  }

  private togglePrologue(): void {
    this.settings.prologueEnabled = !this.settings.prologueEnabled;
    this.prologueButton.textContent = this.prologueLabel();
    this.callbacks.onSettingsChanged(this.settings);
  }

  private toggleInverted(): void {
    this.settings.invertedAxis = !this.settings.invertedAxis;
    this.invertedButton.textContent = this.invertedLabel();
    this.callbacks.onSettingsChanged(this.settings);
  }

  show(): void {
    this.container.style.display = 'flex';
    this.creditsDisplay.start();
    this.music.play('dreadnaught');
  }

  /** The music may still be fading */
  hide(): void {
    this.beepIsDue = false;
    this.container.style.display = 'none';
    this.creditsDisplay.stop();
  }

  dispose(): void {
    this.beepIsDue = false;
    this.music.dispose();
    this.creditsDisplay.dispose();
    this.container.remove();
  }
}
