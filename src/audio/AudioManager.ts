/**
 * Central audio manager — Web Audio context, loading, and buffer cache.
 * Ported from ZylonGameViewController audio setup.
 *
 * There is one for the page: menu, prologue, all games and the end screen share it, so nothing is
 * loaded twice. All audio goes through a master gain node.
 * A pause or a hidden tab stops the context itself, so every sound goes on later where it was.
 */

import { volumeOf } from '@/audio/volumes';

export interface PlayingSound {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

/** A volume on its way from one value to another. Times are those of the context */
interface Fade {
  from: number;
  start: number;
  to: number;
  end: number;
}

export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  /** Loads that are under way or done. A failed one is forgotten, so that it can be tried again */
  private loads = new Map<string, Promise<AudioBuffer | null>>();
  private contextIsMade!: (ctx: AudioContext) => void;
  private readonly context = new Promise<AudioContext>((resolve) => { this.contextIsMade = resolve; });
  /** Sounds that a game waited for although they did not come. The next one does not wait. See preloadAudio() */
  readonly waitedInVain = new Set<string>();
  /** The last fade of each volume */
  private readonly fades = new WeakMap<AudioParam, Fade>();
  private _muted = false;
  private _paused = false;
  private _hidden = false;

  /**
   * Browsers allow sound only after the first click or key, and complain about a context made before
   * it. main.ts calls this then. Do not call it earlier.
   */
  getContext(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
      if (this.standsStill) this.ctx.suspend().catch(() => {});
      this.contextIsMade(this.ctx);
    }
    // Resume if suspended (browser autoplay policy)
    if (this.ctx.state === 'suspended' && !this.standsStill) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getMasterGain(): GainNode {
    this.getContext();
    return this.masterGain!;
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
    if (this.masterGain) {
      this.masterGain.gain.value = value ? 0 : 1;
    }
  }

  get paused(): boolean {
    return this._paused;
  }

  set paused(value: boolean) {
    this.changeStandstill(() => { this._paused = value; });
  }

  /** The tab cannot be seen. Not the same as a pause: that one may go on when the player comes back */
  set hidden(value: boolean) {
    this.changeStandstill(() => { this._hidden = value; });
  }

  private get standsStill(): boolean {
    return this._paused || this._hidden;
  }

  private changeStandstill(change: () => void): void {
    const before = this.standsStill;
    change();
    if (this.standsStill === before) return;
    // Refused only if the browser does not allow sound yet, and then there is nothing to hear
    (before ? this.ctx?.resume() : this.ctx?.suspend())?.catch(() => {});
  }

  /**
   * Load a sound file once. Without it the game goes on in silence: null, and never an exception.
   * The file is fetched at once, and decoded as soon as there is a context.
   */
  loadSound(name: string, url: string): Promise<AudioBuffer | null> {
    const known = this.loads.get(name);
    if (known) return known;

    const load = this.fetchSound(url).then(
      (buffer) => {
        this.buffers.set(name, buffer);
        return buffer;
      },
      () => {
        this.loads.delete(name);
        return null;
      },
    );
    this.loads.set(name, load);
    return load;
  }

  private async fetchSound(url: string): Promise<AudioBuffer> {
    const response = await fetch(url);
    const bytes = await response.arrayBuffer();
    return (await this.context).decodeAudioData(bytes);
  }

  /** Wait for a sound that is being loaded. null if it failed, or if nobody asked for it */
  whenLoaded(name: string): Promise<AudioBuffer | null> {
    return this.loads.get(name) ?? Promise.resolve(null);
  }

  /** Play a loaded sound, as loud as on iOS unless told otherwise. null if it is not there */
  startSound(name: string, loop = false, volume = volumeOf(name)): PlayingSound | null {
    const buffer = this.buffers.get(name);
    if (!buffer) return null;

    const ctx = this.getContext();
    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    source.connect(gain);
    gain.connect(this.getMasterGain());
    source.loop = loop;
    source.start();
    return { source, gain };
  }

  /** The same for who needs only the source node */
  playSound(name: string, loop = false, volume?: number): AudioBufferSourceNode | null {
    return this.startSound(name, loop, volume)?.source ?? null;
  }

  /** Play a sound once and forget it */
  playOneShot(name: string, volume?: number): void {
    this.playSound(name, false, volume);
  }

  /** iOS: setVolume(_:fadeDuration:). From wherever an earlier fade has got to */
  fade({ gain }: GainNode, volume: number, seconds: number): void {
    const now = this.getContext().currentTime;
    const last = this.fades.get(gain);
    const from = this.volumeNow(gain, now);
    if (last && now < last.end && typeof gain.cancelAndHoldAtTime === 'function') {
      gain.cancelAndHoldAtTime(now);
    } else {
      // A fade begins at the last event, so there must be one now
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(from, now);
    }
    gain.linearRampToValueAtTime(volume, now + seconds);
    this.fades.set(gain, { from, start: now, to: volume, end: now + seconds });
  }

  /** Worked out from the last fade, because not every browser says in gain.value how far that has got */
  private volumeNow(gain: AudioParam, now: number): number {
    const last = this.fades.get(gain);
    if (!last) return gain.value;
    if (now >= last.end) return last.to;
    return last.from + ((last.to - last.from) * (now - last.start)) / (last.end - last.start);
  }

  /** Get a cached buffer by name (for direct-playback use) */
  getBuffer(name: string): AudioBuffer | null {
    return this.buffers.get(name) ?? null;
  }

  /** Check if a sound is cached */
  hasSound(name: string): boolean {
    return this.buffers.has(name);
  }
}
