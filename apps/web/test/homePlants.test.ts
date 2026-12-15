import { describe, expect, it } from 'vitest';
import { homeScatterCount } from '../src/island/c/plants';

describe('how many plants the home island draws', () => {
  it('draws every tree at every quality level', () => {
    for (const kind of ['pine-a', 'pine-b', 'broad-c']) {
      for (const level of [0, 1, 2, 3, 4] as const) expect(homeScatterCount(kind, 43, level), `${kind} at ${level}`).toBe(43);
    }
  });

  it('thins small plants by level, as the mining island does', () => {
    expect(homeScatterCount('tuft-a', 100, 4)).toBe(100);
    expect(homeScatterCount('tuft-a', 100, 2)).toBe(60);
    expect(homeScatterCount('tuft-a', 100, 0)).toBe(15);
    expect(homeScatterCount('bush-a', 3, 0)).toBe(2);
  });
});
