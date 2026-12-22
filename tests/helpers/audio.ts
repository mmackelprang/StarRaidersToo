/** Every sound file lasts this long, apart from the music */
const CLIP_SECONDS = 1;
const MUSIC_SECONDS = 160;
const isMusic = (name: string) => ['dreadnaught', 'zylonHope'].includes(name);

interface FakeBuffer { name: string; duration: number }

/** A volume that can change along a line, as that of the browser does */
class FakeParam {
  private line: { from: number; start: number; end: number; to: number } | null = null;
  private level: number;

  constructor(private readonly context: FakeAudioContext, value: number) {
    this.level = value;
  }

  /** What the player hears */
  get heard(): number {
    if (!this.line) return this.level;
    const { from, start, end, to } = this.line;
    const { currentTime } = this.context;
    if (currentTime >= end) return to;
    return from + ((to - from) * (currentTime - start)) / (end - start);
  }
  /** What a browser says. Some name the last value that was set, not the one a fade has got to */
  get value(): number {
    return FakeAudioContext.hidesFades ? this.level : this.heard;
  }
  set value(value: number) {
    this.line = null;
    this.level = value;
  }
  /** Not in every browser. Without a fade under way it does nothing, not even set a new start for the next one */
  readonly cancelAndHoldAtTime = FakeAudioContext.canHold ? () => {
    if (this.line && this.context.currentTime < this.line.end) this.value = this.heard;
  } : undefined;
  cancelScheduledValues(): void {
    this.line = null;
  }
  setValueAtTime(value: number): void {
    this.value = value;
  }
  /** It begins at the event before it, which may be long ago */
  linearRampToValueAtTime(to: number, end: number): void {
    this.line = { from: this.heard, start: this.line?.end ?? this.context.currentTime, end, to };
  }
}

interface FakeGain { gain: FakeParam }
interface Running { name: string; context: FakeAudioContext; end: number }

/** A sound card that only takes notes */
export class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  static started: string[] = [];
  /** Behave like a browser whose gain.value does not follow a fade */
  static hidesFades = false;
  /** Have cancelAndHoldAtTime() */
  static canHold = false;
  /** Sounds that go round until somebody stops them */
  static looping = new Set<string>();
  private static gains = new Map<string, FakeGain>();
  private static sources = new Set<Running>();

  state = 'running';
  sampleRate = 44100;
  destination = {};
  private readonly made = performance.now();
  /** The time of a context that is suspended stands still */
  private stoodStill = 0;
  private suspendedAt: number | null = null;

  constructor() {
    FakeAudioContext.all.push(this);
  }

  /** Forget everything that earlier tests played */
  static reset(): void {
    FakeAudioContext.all = [];
    FakeAudioContext.started = [];
    FakeAudioContext.hidesFades = false;
    FakeAudioContext.canHold = false;
    FakeAudioContext.looping.clear();
    FakeAudioContext.gains.clear();
    FakeAudioContext.sources.clear();
  }

  /** What can be heard now, loops too, in alphabetical order */
  static running(): string[] {
    return [...FakeAudioContext.sources].filter((s) => s.context.currentTime < s.end).map((s) => s.name).sort();
  }

  /** How loud the last start of a sound is now */
  static gainOf(name: string): number | undefined {
    return FakeAudioContext.gains.get(name)?.gain.heard;
  }

  get currentTime(): number {
    return ((this.suspendedAt ?? performance.now()) - this.made - this.stoodStill) / 1000;
  }
  async suspend() {
    this.state = 'suspended';
    this.suspendedAt ??= performance.now();
  }
  async resume() {
    this.state = 'running';
    if (this.suspendedAt !== null) this.stoodStill += performance.now() - this.suspendedAt;
    this.suspendedAt = null;
  }
  async close() { this.state = 'closed'; }
  createGain() {
    return { gain: new FakeParam(this, 1), connect() {}, disconnect() {} };
  }
  createBufferSource() {
    const running: Running = { name: '', context: this, end: Infinity };
    return {
      buffer: null as FakeBuffer | null,
      gain: null as FakeGain | null,
      loop: false,
      connect(gain: FakeGain) { this.gain = gain; },
      disconnect() {},
      start(when = 0) {
        const { name, duration } = this.buffer!;
        FakeAudioContext.started.push(name);
        if (this.loop) FakeAudioContext.looping.add(name);
        else running.end = Math.max(when, running.context.currentTime) + duration;
        running.name = name;
        FakeAudioContext.sources.add(running);
        if (this.gain) FakeAudioContext.gains.set(name, this.gain);
      },
      stop() {
        if (this.loop) FakeAudioContext.looping.delete(this.buffer!.name);
        FakeAudioContext.sources.delete(running);
      },
    };
  }
  async decodeAudioData(name: unknown): Promise<FakeBuffer> {
    if (!name) throw new DOMException('Unable to decode audio data', 'EncodingError');
    return { name: String(name), duration: isMusic(String(name)) ? MUSIC_SECONDS : CLIP_SECONDS };
  }
}

/** A server with every sound file, except those that are missing. Give it to vi.stubGlobal('fetch', ...) */
export function soundServer(missing: string[] = []) {
  return async (url: string) => {
    if (url.endsWith('.glb')) return new Promise<never>(() => {}); // Models may take as long as they like
    const name = url.split('/').pop()!.replace('.mp3', '');
    return { arrayBuffer: async () => (missing.includes(name) ? '' : name) };
  };
}
