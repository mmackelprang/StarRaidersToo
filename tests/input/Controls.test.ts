import { expect, it } from 'vitest';
import guide from '../../guide.html?raw';
import { ACTION_KEYS, GAMEPAD_BUTTONS, MAP_KEYS, STEERING_KEYS, TOUCH_BUTTONS } from '@/input/Controls';

const lists = { STEERING_KEYS, ACTION_KEYS, MAP_KEYS, TOUCH_BUTTONS, GAMEPAD_BUTTONS };

it('no key does two things at the same time', () => {
  // The arrows steer in flight and choose a sector on the map
  for (const together of [{ ...STEERING_KEYS, ...ACTION_KEYS }, { ...ACTION_KEYS, ...MAP_KEYS }]) {
    const codes = Object.values(together).flatMap((key) => [...key.codes]);
    expect(new Set(codes).size).toBe(codes.length);
  }
});

it("neither the controls nor the player's guide tell of god mode", () => {
  expect(guide).toContain('Quick start');
  expect(guide + JSON.stringify(lists)).not.toMatch(/\bgod\b|invulnerab|invincib|cheat|Z ?Y ?L ?O ?N\b(?! (Empire|Lord))/i);
});
