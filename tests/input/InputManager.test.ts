import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { InputManager } from '@/input/InputManager';
import { FakeElement, fakeEvent, stubBrowser } from '../helpers/dom';

const KEY = 0.008;

let window: EventTarget;
beforeEach(() => { window = stubBrowser(); });
afterEach(() => { vi.unstubAllGlobals(); });

function setUp(invertedAxis = false) {
  const parent = new FakeElement();
  const input = new InputManager(parent.asHtml());
  input.invertedAxis = invertedAxis;
  return { input, stick: parent.children[0] };
}

const key = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(fakeEvent(type, { code }));
/** Drag the joystick to its edge. It is 150 pixels wide */
const drag = (stick: FakeElement, clientX: number, clientY: number) =>
  stick.dispatchEvent(fakeEvent('pointerdown', { clientX, clientY, pointerId: 1 }));

describe('Steering', () => {
  it('W pitches up, D turns right', () => {
    const { input } = setUp();
    key('keydown', 'KeyW');
    key('keydown', 'KeyD');
    expect(input.getInput()).toEqual({ xThrust: KEY, yThrust: KEY });
  });

  it('adds the gamepad stick', () => {
    const { input } = setUp();
    expect(input.getInput({ xThrust: 0.01, yThrust: -0.02 })).toEqual({ xThrust: 0.01, yThrust: -0.02 });
  });

  it('Invert Axis turns the pitch of joystick, keys and gamepad around, but not the yaw', () => {
    const { input, stick } = setUp(true);
    key('keydown', 'KeyW');
    key('keydown', 'KeyD');
    expect(input.getInput()).toEqual({ xThrust: -KEY, yThrust: KEY });
    key('keyup', 'KeyW');
    key('keyup', 'KeyD');
    const pad = input.getInput({ xThrust: 0.01, yThrust: 0.02 });
    expect(pad).toEqual({ xThrust: -0.01, yThrust: 0.02 });
    drag(stick, 75, 0);
    expect(input.getInput().xThrust).toBeCloseTo(-0.01);
  });

  it('stops when a key is released, also if nobody asked for the input meanwhile', () => {
    const { input } = setUp();
    key('keydown', 'KeyD');
    expect(input.getInput().yThrust).toBe(KEY);
    key('keyup', 'KeyD'); // The map is open, so the game does not steer
    expect(input.getInput().yThrust).toBe(0);
  });

  it('stops when the window loses the focus', () => {
    const { input } = setUp();
    key('keydown', 'KeyD');
    window.dispatchEvent(fakeEvent('blur'));
    expect(input.getInput().yThrust).toBe(0);
  });

  it('lets go of the joystick when it is hidden under the finger', () => {
    const { input, stick } = setUp();
    drag(stick, 150, 75);
    expect(input.getInput().yThrust).toBeCloseTo(0.01);
    input.hideJoystick(); // The browser then sends the end of the touch elsewhere
    expect(input.getInput().yThrust).toBe(0);
  });

  it('hears nothing after dispose()', () => {
    const { input, stick } = setUp();
    input.dispose();
    key('keydown', 'KeyD');
    drag(stick, 150, 75);
    expect(input.getInput()).toEqual({ xThrust: 0, yThrust: 0 });
  });
});
