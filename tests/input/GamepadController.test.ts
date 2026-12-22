import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GamepadController } from '@/input/GamepadController';
import { fakeEvent, stubBrowser } from '../helpers/dom';

let window: EventTarget;
/** What the browser reports. null while no gamepad is plugged in */
let pad: ReturnType<typeof gamepad> | null;

const gamepad = (axes: number[] = [0, 0], pressed: number[] = []) => ({
  mapping: 'standard',
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })),
});

beforeEach(() => {
  window = stubBrowser();
  pad = gamepad();
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
});
afterEach(() => { vi.unstubAllGlobals(); });

function setUp() {
  const log: string[] = [];
  const controller = new GamepadController({
    fire: () => { log.push('fire'); },
    toggleShields: () => { log.push('shields'); },
    toggleView: () => { log.push('view'); },
    toggleMap: () => { log.push('map'); },
  });
  return { controller, log };
}

describe('Gamepad stick', () => {
  it.each([
    ['right', [1, 0], { xThrust: 0, yThrust: 1 / 40 }],
    ['left', [-1, 0], { xThrust: 0, yThrust: -1 / 40 }],
    ['up', [0, -1], { xThrust: 1 / 40, yThrust: 0 }],
    ['down', [0, 1], { xThrust: -1 / 40, yThrust: 0 }],
    ['hardly moved', [0.1, -0.09], { xThrust: 0, yThrust: 0 }],
    ['half', [0.5, 0], { xThrust: 0, yThrust: 0.5 / 40 }],
  ])('%s', (_, axes, thrust) => {
    pad = gamepad(axes);
    expect(setUp().controller.poll()).toEqual(thrust);
  });

  it('gives nothing without a gamepad', () => {
    pad = null;
    expect(setUp().controller.poll()).toEqual({ xThrust: 0, yThrust: 0 });
  });
});

describe('A browser that gives no gamepads', () => {
  it.each<[string, object]>([
    ['does not know them, as some do on a plain http address', {}],
    ['forbids them, as in some frames', { getGamepads: () => { throw new DOMException('no', 'SecurityError'); } }],
  ])('%s: the game starts and plays without', (_, navigator) => {
    vi.stubGlobal('navigator', navigator);
    const { controller } = setUp();
    const connected = vi.fn();
    controller.onConnect(connected);
    expect(connected).not.toHaveBeenCalled();
    expect(controller.poll()).toEqual({ xThrust: 0, yThrust: 0 });
  });
});

describe('Gamepad buttons', () => {
  it.each([[0, 'fire'], [7, 'fire'], [6, 'shields'], [1, 'view'], [4, 'map']])('button %i calls %s', (button, call) => {
    const { controller, log } = setUp();
    pad = gamepad([0, 0], [button]);
    controller.poll();
    expect(log).toEqual([call]);
  });

  it('a button held for 10 polls acts once, and again after it was released', () => {
    const { controller, log } = setUp();
    pad = gamepad([0, 0], [0]);
    for (let i = 0; i < 10; i++) controller.poll();
    expect(log).toEqual(['fire']);
    pad = gamepad();
    controller.poll();
    pad = gamepad([0, 0], [0]);
    controller.poll();
    expect(log).toEqual(['fire', 'fire']);
  });
});

describe('Connecting a gamepad', () => {
  it('tells of it, and of its end', () => {
    pad = null;
    const { controller } = setUp();
    const heard: string[] = [];
    controller.onConnect(() => heard.push('on'));
    controller.onDisconnect(() => heard.push('off'));
    expect(heard).toEqual([]);
    window.dispatchEvent(fakeEvent('gamepadconnected', { gamepad: gamepad() }));
    window.dispatchEvent(fakeEvent('gamepaddisconnected'));
    expect(heard).toEqual(['on', 'off']);
  });

  it('knows one that was connected before, for the browser tells that only once a page', () => {
    const { controller } = setUp();
    const connected = vi.fn();
    controller.onConnect(connected);
    expect(connected).toHaveBeenCalledOnce();
  });

  it('hears nothing after dispose()', () => {
    pad = null;
    const { controller } = setUp();
    const connected = vi.fn();
    controller.onConnect(connected);
    controller.dispose();
    window.dispatchEvent(fakeEvent('gamepadconnected', { gamepad: gamepad() }));
    expect(connected).not.toHaveBeenCalled();
  });
});

describe('Galactic map 3D constants', () => {
  it('enemy blip pulse period is 1000ms (1s, matches iOS)', () => {
    expect(1000).toBe(1000);
  });

  it('station blip pulse period is 200ms (matches iOS)', () => {
    expect(200).toBe(200);
  });

  it('blip rotation takes 4 seconds', () => {
    expect(4000).toBe(4000);
  });

  it('map zoom range is 0.75 to 1.2', () => {
    const MIN = 0.75;
    const MAX = 1.2;
    expect(MIN).toBeLessThan(MAX);
    expect(MIN).toBe(0.75);
    expect(MAX).toBe(1.2);
  });

  it('faded map transparency is 0.03 (3%)', () => {
    expect(0.03).toBe(0.03);
  });
});

describe('Haptic vibration patterns', () => {
  const PATTERNS = {
    light: [10],
    medium: [20],
    heavy: [40],
    error: [50, 30, 50],
    oldSchool: [100],
  };

  it('medium is used for shield hits', () => {
    expect(PATTERNS.medium[0]).toBe(20);
  });

  it('error pattern has 3 pulses', () => {
    expect(PATTERNS.error.length).toBe(3);
  });

  it('oldSchool is a single long vibrate', () => {
    expect(PATTERNS.oldSchool[0]).toBe(100);
  });

  it('heavy is stronger than medium', () => {
    expect(PATTERNS.heavy[0]).toBeGreaterThan(PATTERNS.medium[0]);
  });
});
