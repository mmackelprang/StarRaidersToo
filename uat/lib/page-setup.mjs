/** Runs in the page before the game does. Each function must stand alone, because it is sent to the browser */

/** Replace Math.random by a repeatable generator (mulberry32) */
export function seedRandom(seed) {
  let state = seed >>> 0;
  Math.random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Note which sound file each started sound came from: window.__ear.
 * It sees what the game asks the browser to play, not what comes out of the speakers.
 */
export function installEar() {
  const nameOfBytes = new WeakMap();
  const nameOfBuffer = new WeakMap();
  const gainAfter = new WeakMap();
  const ear = { started: [], tones: 0, undecodable: [], gains: {}, contexts: [] };
  window.__ear = ear;
  window.AudioContext = class extends AudioContext {
    constructor(...args) {
      super(...args);
      ear.contexts.push(this);
    }
  };

  const readBytes = Response.prototype.arrayBuffer;
  Response.prototype.arrayBuffer = async function () {
    const bytes = await readBytes.call(this);
    nameOfBytes.set(bytes, new URL(this.url).pathname.split('/').pop().replace(/\.\w+$/, ''));
    return bytes;
  };
  const decode = BaseAudioContext.prototype.decodeAudioData;
  BaseAudioContext.prototype.decodeAudioData = async function (bytes, ...rest) {
    const name = nameOfBytes.get(bytes);
    try {
      const buffer = await decode.call(this, bytes, ...rest);
      nameOfBuffer.set(buffer, name);
      return buffer;
    } catch (error) {
      ear.undecodable.push(name);
      throw error;
    }
  };
  const start = AudioBufferSourceNode.prototype.start;
  AudioBufferSourceNode.prototype.start = function (...args) {
    const name = nameOfBuffer.get(this.buffer) ?? 'unknown';
    ear.started.push(name);
    ear.gains[name] = gainAfter.get(this);
    return start.apply(this, args);
  };
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (target, ...rest) {
    if (target instanceof GainNode) gainAfter.set(this, target);
    return connect.call(this, target, ...rest);
  };
  const startTone = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function (...args) {
    ear.tones += 1;
    return startTone.apply(this, args);
  };
}

/** Count listeners that the page adds to the window and does not remove: window.__listeners() */
export function countListeners() {
  const watched = ['keydown', 'keyup', 'blur', 'resize', 'gamepadconnected', 'gamepaddisconnected'];
  const active = new Map(watched.map(type => [type, new Set()]));
  const add = window.addEventListener;
  const remove = window.removeEventListener;
  window.addEventListener = function (type, listener, ...rest) {
    const signal = rest[0]?.signal;
    if (!signal?.aborted) active.get(type)?.add(listener);
    signal?.addEventListener('abort', () => active.get(type)?.delete(listener));
    return add.call(window, type, listener, ...rest);
  };
  window.removeEventListener = function (type, listener, ...rest) {
    active.get(type)?.delete(listener);
    return remove.call(window, type, listener, ...rest);
  };
  window.__listeners = () => Object.fromEntries([...active].map(([type, set]) => [type, set.size]));
}
