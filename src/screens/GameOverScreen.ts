/**
 * Game over screen — displays rank and cause via typewriter effect.
 * Ported from ZylonGameViewController.endGame().
 *
 * Shows cause message + rank at 0.05s/char speed.
 * Restart button appears after 6 seconds. A click or tap anywhere, or Enter, shows all of it at once, and the next one leaves.
 */

import type { AudioManager } from '@/audio/AudioManager';
import { TelemetryDisplay, GAME_OVER_CHAR_SPEED } from '@/ui/TelemetryDisplay';
import { onAnyPress } from '@/input/AnyPress';
import { calculateRank, rankLabel } from '@/core/RankCalculator';
import type { Screen } from '@/core/ScreenManager';

/** Whoever still fires must not tap the result away before reading it. A press so soon after another does not leave */
const HAMMERING_SECONDS = 0.5;

/** Delay before showing restart button (seconds) */
const RESTART_BUTTON_DELAY = 6.0;

/** Delay before starting typewriter after game end (seconds) */
const TYPEWRITER_START_DELAY = 1.0;

export class GameOverScreen implements Screen {
  private container: HTMLDivElement;
  private telemetry: TelemetryDisplay;
  private restartButton: HTMLButtonElement;
  private hint: HTMLDivElement;
  private onRestart: () => void;
  /** While the screen is shown and nobody has left it */
  private presses: AbortController | null = null;
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private startTimer: ReturnType<typeof setTimeout> | null = null;
  /** Begin to type. Null once that has happened */
  private type: (() => void) | null = null;
  private lastPress = -Infinity;

  constructor(parent: HTMLElement, onRestart: () => void, audioManager: AudioManager) {
    this.onRestart = onRestart;

    this.container = document.createElement('div');
    this.container.style.cssText =
      'position:absolute;top:0;left:0;width:100%;height:100%;' +
      'background:rgba(0,0,0,0.85);z-index:100;';

    // Restart button (initially hidden)
    this.restartButton = document.createElement('button');
    this.restartButton.textContent = 'RETURN TO BASE';
    this.restartButton.style.cssText =
      'position:absolute;bottom:calc(var(--return-bottom) + var(--safe-bottom));left:50%;transform:translateX(-50%);' +
      'background:transparent;border:1px solid #0ff;color:#0ff;' +
      'font-family:"Courier New",monospace;font-size:max(var(--text-min),1.5vw);min-height:var(--button-min);' +
      'padding:1vh 3vw;cursor:pointer;opacity:0;' +
      'transition:opacity 1s ease;pointer-events:none;z-index:110;';
    this.restartButton.addEventListener('click', () => this.pressButton());
    this.container.appendChild(this.restartButton);

    this.hint = document.createElement('div');
    this.hint.className = 'continue-hint';
    this.hint.style.cssText =
      'position:absolute;bottom:calc(var(--return-bottom) + var(--return-height) + 1vh + var(--safe-bottom));left:var(--safe-left);right:var(--safe-right);' +
      'text-align:center;color:#8f8;font-family:"Courier New",monospace;font-size:max(var(--text-min),1vw);';
    this.container.appendChild(this.hint);

    parent.appendChild(this.container);
    this.telemetry = new TelemetryDisplay(this.container, audioManager);
    this.container.style.display = 'none';
  }

  /** Show the game over screen with the given cause and stats */
  showWithResults(
    cause: string,
    occupiedSectorRatio: number,
    difficultyScalar: number,
  ): void {
    this.container.style.display = 'block';
    this.telemetry.show();
    this.telemetry.clear();

    const rank = calculateRank(occupiedSectorRatio, difficultyScalar);
    const message =
      `Zylon Command to all sectors. ${cause}\n\n` +
      `${rankLabel(cause)}: ${rank}`;

    // Start typewriter after brief delay
    this.type = () => {
      this.type = null;
      this.telemetry.writeMessage(message, GAME_OVER_CHAR_SPEED);
    };
    this.startTimer = setTimeout(() => this.type?.(), TYPEWRITER_START_DELAY * 1000);

    // Show restart button after delay
    this.restartTimer = setTimeout(() => this.showButton(), RESTART_BUTTON_DELAY * 1000);
  }

  private showButton(): void {
    this.restartButton.style.opacity = '1';
    this.restartButton.style.pointerEvents = 'auto';
  }

  private press(): void {
    const now = performance.now();
    const isHammering = now - this.lastPress < HAMMERING_SECONDS * 1000;
    this.lastPress = now;
    if (this.type || this.telemetry.isWriting) {
      this.type?.();
      this.telemetry.complete();
      this.showButton();
    } else if (!isHammering) {
      this.leave();
    }
  }

  /** A click or tap on it has just gone through press(), which decides. Space or a screen reader makes only a click */
  private pressButton(): void {
    if (performance.now() - this.lastPress >= HAMMERING_SECONDS * 1000) this.leave();
  }

  /** The change of the screens is over. Before that, showWithResults() has begun to type */
  show(): void {
    this.container.style.display = 'block';
    this.telemetry.show();
    this.hint.textContent = window.matchMedia('(pointer: coarse)').matches ? 'TAP TO CONTINUE' : 'ENTER OR CLICK TO CONTINUE';
    this.presses?.abort();
    this.presses = new AbortController();
    this.lastPress = -Infinity;
    onAnyPress(() => this.press(), this.presses.signal);
  }

  /** Once */
  private leave(): void {
    if (!this.presses) return;
    this.stop();
    this.onRestart();
  }

  hide(): void {
    this.container.style.display = 'none';
    this.stop();
    this.telemetry.hide();
    this.telemetry.clear();
    this.restartButton.style.opacity = '0';
    this.restartButton.style.pointerEvents = 'none';
    this.hint.textContent = '';
  }

  private stop(): void {
    this.presses?.abort();
    this.presses = null;
    this.type = null;
    this.telemetry.abort();
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.startTimer) {
      clearTimeout(this.startTimer);
      this.startTimer = null;
    }
  }

  dispose(): void {
    this.stop();
    this.telemetry.dispose();
    this.container.remove();
  }
}
