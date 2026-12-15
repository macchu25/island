import { describe, expect, it } from 'vitest';
import { HOME_TREE_SHARE, homeScatterCount } from '../src/island/c/plants';

describe('how many plants the home island draws', () => {
  it('draws the same trees at every quality level', () => {
    for (const kind of ['pine-a', 'pine-b', 'broad-c']) {
      const counts = ([0, 1, 2, 3, 4] as const).map((level) => homeScatterCount(kind, 300, level));
      expect(new Set(counts).size, kind).toBe(1);
      expect(counts[0], kind).toBe(Math.ceil(300 * HOME_TREE_SHARE));
    }
  });

  it('thins small plants by level, as the mining island does', () => {
    expect(homeScatterCount('tuft-a', 100, 4)).toBe(100);
    expect(homeScatterCount('tuft-a', 100, 2)).toBe(60);
    expect(homeScatterCount('tuft-a', 100, 0)).toBe(15);
    expect(homeScatterCount('bush-a', 3, 0)).toBe(2);
  });
});
