/**
 * Messages of the ship's computer during the game, typed with a rattle into the lower third of the view.
 * iOS: telemetryView in ZylonGameViewController. One message at a time: a new one replaces the old.
 */

import { AudioManager } from '@/audio/AudioManager';
import { TelemetryDisplay } from '@/ui/TelemetryDisplay';

export class MessageDisplay {
  private telemetry: TelemetryDisplay;

  constructor(parentElement: HTMLElement, audioManager: AudioManager) {
    this.telemetry = new TelemetryDisplay(parentElement, audioManager, 'lowerThird');
  }

  /** Type this. An empty text takes the current message away, even half typed */
  show(text: string): void {
    this.telemetry.abort();
    this.telemetry.clear();
    if (!text) {
      this.telemetry.hide();
      return;
    }
    this.telemetry.show();
    this.telemetry.writeMessage(text);
  }

  set paused(paused: boolean) {
    this.telemetry.paused = paused;
  }

  /** The object viewer is open */
  set covered(covered: boolean) {
    this.telemetry.covered = covered;
  }

  dispose(): void {
    this.telemetry.dispose();
  }
}
