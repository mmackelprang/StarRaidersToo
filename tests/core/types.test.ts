import { describe, expect, it } from 'vitest';
import { Difficulty, difficultyScalar } from '@/core/types';

describe('Difficulty scalar values', () => {
  it('Novice = 1', () => expect(difficultyScalar(Difficulty.Novice)).toBe(1));
  it('Pilot = 2', () => expect(difficultyScalar(Difficulty.Pilot)).toBe(2));
  it('Commander = 3', () => expect(difficultyScalar(Difficulty.Commander)).toBe(3));
  it('Warrior = 4', () => expect(difficultyScalar(Difficulty.Warrior)).toBe(4));
  it('Lord = 5', () => expect(difficultyScalar(Difficulty.Lord)).toBe(5));
});
