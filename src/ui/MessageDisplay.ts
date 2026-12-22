/**
 * Messages of the ship's computer during the game, typed with a rattle into the lower third of the view.
 * iOS: telemetryView in ZylonGameViewController. One message at a time: a new one replaces the old.
 */

import { AudioManager } from '@/audio/AudioManager';
import { TelemetryAudio } from '@/audio/TelemetryAudio';
import { TelemetryDisplay } from '@/ui/TelemetryDisplay';

export class MessageDisplay {
  private telemetry: TelemetryDisplay;
  private sound: TelemetryAudio;

  constructor(parentElement: HTMLElement, audioManager: AudioManager) {
    this.telemetry = new TelemetryDisplay(parentElement, 'lowerThird');
    this.sound = new TelemetryAudio(audioManager);
  }

  /** Type this. An empty text takes the current message away, even half typed */
  show(text: string): void {
    this.telemetry.abort();
    this.telemetry.clear();
    this.sound.stop();
    if (!text) {
      this.telemetry.hide();
      return;
    }
    this.telemetry.show();
    this.sound.start();
    this.telemetry.writeMessage(text, undefined, () => this.sound.stop());
  }

  /** Letters and cursor stand still. AudioManager does the same with the sound */
  set paused(paused: boolean) {
    this.telemetry.paused = paused;
  }

  dispose(): void {
    this.sound.dispose();
    this.telemetry.dispose();
  }
}
