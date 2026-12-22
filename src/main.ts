/**
 * Entry point — orchestrates screen flow: MainMenu → Prologue → Game → GameOver.
 */

import '@/ui/layout.css';
import { Game } from '@/Game';
import { AudioManager } from '@/audio/AudioManager';
import { ALL_AUDIO, loadAudio } from '@/audio/AudioPreloader';
import { GameStateManager } from '@/core/GameStateManager';
import { ScreenManager } from '@/core/ScreenManager';
import { MainMenu } from '@/screens/MainMenu';
import { PrologueScreen } from '@/screens/PrologueScreen';
import { GameOverScreen } from '@/screens/GameOverScreen';

const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas element #gameCanvas not found');
}

const parent = canvas.parentElement!;
const stateManager = new GameStateManager();
const screenManager = new ScreenManager(parent);

/** iOS lets the last explosion and the flash be seen before the result: boomAndLose(), justWin() */
const SECONDS_UNTIL_RESULT = 2;

// One for the whole page. The files come while the player is in the menu
const audioManager = new AudioManager();
void loadAudio(audioManager, ALL_AUDIO);
// Browsers allow sound only from the first click or key on. Before the buttons get it, because they beep.
// Each time, because a key such as Escape does not count for all of them
// The buttons for touch make no click, and a phone may have stopped the sound while the game was away
for (const type of ['click', 'keydown', 'pointerup']) {
  window.addEventListener(type, () => { audioManager.getContext(); }, { capture: true });
}

// The game pauses by itself then, but menu, prologue and end screen have sound too
const followTab = () => { audioManager.hidden = document.hidden; };
document.addEventListener('visibilitychange', followTab);
followTab();

let currentGame: Game | null = null;
let resultTimer: ReturnType<typeof setTimeout> | undefined;

function endCurrentGame(): void {
  clearTimeout(resultTimer);
  currentGame?.dispose();
  currentGame = null;
}

// Game over screen
const gameOverScreen = new GameOverScreen(parent, () => {
  // Restart — return to main menu
  endCurrentGame();
  screenManager.transitionTo('mainMenu', 2.0);
}, audioManager);

// Prologue screen
const prologueScreen = new PrologueScreen(parent, () => {
  screenManager.transitionTo('game');
}, audioManager);

// Main menu
const mainMenu = new MainMenu(parent, stateManager.settings, {
  onStartGame: () => {
    stateManager.saveSettings();
    if (stateManager.settings.prologueEnabled) {
      screenManager.transitionTo('prologue');
    } else {
      screenManager.transitionTo('game');
    }
  },
  onSettingsChanged: (settings) => {
    stateManager.settings = settings;
    stateManager.saveSettings();
  },
}, audioManager);

// Register a game screen adapter
const gameScreen = {
  show: () => {
    canvas.style.display = 'block';
    currentGame = new Game(canvas, {
      audioManager,
      stateManager,
      onGameEnd: (cause, ratio, scalar) => {
        resultTimer = setTimeout(() => {
          gameOverScreen.showWithResults(cause, ratio, scalar);
          screenManager.transitionTo('gameOver');
        }, SECONDS_UNTIL_RESULT * 1000);
      },
    });
  },
  hide: () => {
    canvas.style.display = 'none';
    endCurrentGame();
  },
  dispose: endCurrentGame,
};

screenManager.registerScreen('mainMenu', mainMenu);
screenManager.registerScreen('prologue', prologueScreen);
screenManager.registerScreen('game', gameScreen);
screenManager.registerScreen('gameOver', gameOverScreen);

// Start at main menu
screenManager.showImmediate('mainMenu');

// Test hook for the UAT suite (docs/uat/README.md). Not part of any build
if (import.meta.env.DEV && new URLSearchParams(location.search).has('uat')) {
  void import('@/dev/uatHook').then(({ installUatHook }) =>
    installUatHook({ screen: () => screenManager.current, game: () => currentGame }));
}
