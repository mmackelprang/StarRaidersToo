/**
 * Entry point — orchestrates screen flow: MainMenu → Prologue → Game → GameOver.
 */

import '@/ui/layout.css';
import { Game } from '@/Game';
import { AudioManager } from '@/audio/AudioManager';
import { ALL_AUDIO, loadAudio } from '@/audio/AudioPreloader';
import { GameStateManager } from '@/core/GameStateManager';
import { ScreenManager } from '@/core/ScreenManager';
import { NoWebGlError } from '@/scene/SceneSetup';
import { ACTION_KEYS } from '@/input/Controls';
import { MainMenu } from '@/screens/MainMenu';
import { PrologueScreen } from '@/screens/PrologueScreen';
import { GameOverScreen } from '@/screens/GameOverScreen';
import { FailureNotice } from '@/screens/FailureNotice';
import { waitForResult } from '@/screens/ResultWait';
import { GuideOverlay } from '@/ui/GuideOverlay';

const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement;
if (!canvas) {
  throw new Error('Canvas element #gameCanvas not found');
}

const parent = canvas.parentElement!;
const stateManager = new GameStateManager();
const screenManager = new ScreenManager(parent);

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

const guide = new GuideOverlay(parent);
/** Not while the menu fades out, or a game would begin behind it */
const openGuideFromMenu = () => {
  if (screenManager.current === 'mainMenu' && !screenManager.isChanging) guide.open();
};
// In a game KeyBindings opens it, because the game has to pause. The browser never opens its own help, whatever the screen
window.addEventListener('keydown', (e) => {
  if (e.code !== ACTION_KEYS.guide.codes[0]) return;
  e.preventDefault();
  if (!e.repeat) openGuideFromMenu();
}, { capture: true });

let currentGame: Game | null = null;
let stopWaiting: (() => void) | undefined;

function endCurrentGame(): void {
  stopWaiting?.();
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
  onGuide: openGuideFromMenu,
}, audioManager);

// Instead of a game that cannot start
const failureNotice = new FailureNotice(parent, () => screenManager.transitionTo('mainMenu'));

function giveUpGame(error: unknown): void {
  endCurrentGame();
  if (error instanceof NoWebGlError) {
    console.warn(error); // The browser is to blame, not the game
    failureNotice.show('This game needs WebGL. Turn on hardware acceleration in your browser, or try another browser.');
  } else {
    console.error(error);
    failureNotice.show('The game could not start. Reload the page, or try another browser.');
  }
}

// Register a game screen adapter
const gameScreen = {
  show: () => {
    canvas.style.display = 'block';
    try {
      currentGame = new Game(canvas, {
        audioManager,
        stateManager,
        onGameEnd: (cause, ratio, scalar) => {
          stopWaiting = waitForResult(() => {
            gameOverScreen.showWithResults(cause, ratio, scalar);
            screenManager.transitionTo('gameOver');
          }, () => currentGame?.skipEnding());
        },
        guide,
        onFailure: giveUpGame,
      });
    } catch (error) {
      giveUpGame(error);
    }
  },
  hide: () => {
    canvas.style.display = 'none';
    failureNotice.hide();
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
