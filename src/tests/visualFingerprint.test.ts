import { describe, expect, it } from 'vitest';
import { cosineSimilarity } from '../lib/visualFingerprint';

describe('cosineSimilarity', () => {
  it('zwraca 1 dla identycznych wektorów i 0 dla ortogonalnych', () => {
    expect(cosineSimilarity([1, 2, 3], [1, 2, 3])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([], [])).toBe(0);
  });
});
