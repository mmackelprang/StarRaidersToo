/** Every sound file lasts this long */
const CLIP_SECONDS = 1;

interface FakeBuffer { name: string; duration: number }
interface FakeGain { gain: { value: number } }

/** A sound card that only takes notes */
export class FakeAudioContext {
  static all: FakeAudioContext[] = [];
  static started: string[] = [];
  private static gains = new Map<string, FakeGain>();

  state = 'running';
  currentTime = 0;
  sampleRate = 44100;
  destination = {};

  constructor() {
    FakeAudioContext.all.push(this);
  }
  async suspend() { this.state = 'suspended'; }
  async resume() { this.state = 'running'; }
  async close() { this.state = 'closed'; }
  createGain() {
    return { gain: { value: 1 }, connect() {}, disconnect() {} };
  }
  /** How loud the last start of a sound is now */
  static gainOf(name: string): number | undefined {
    return FakeAudioContext.gains.get(name)?.gain.value;
  }
  createBuffer(): FakeBuffer {
    return { name: 'silence', duration: 0 };
  }
  createBufferSource() {
    return {
      buffer: null as FakeBuffer | null,
      gain: null as FakeGain | null,
      connect(gain: FakeGain) { this.gain = gain; },
      disconnect() {},
      start() {
        FakeAudioContext.started.push(this.buffer!.name);
        if (this.gain) FakeAudioContext.gains.set(this.buffer!.name, this.gain);
      },
      stop() {},
    };
  }
  createOscillator() {
    return {
      frequency: { value: 0 },
      connect() {},
      disconnect() {},
      start() { FakeAudioContext.started.push('tone'); },
      stop() {},
    };
  }
  async decodeAudioData(name: unknown): Promise<FakeBuffer> {
    return { name: String(name), duration: CLIP_SECONDS };
  }
}
