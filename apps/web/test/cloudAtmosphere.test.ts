import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_ENTRIES, entriesForLayer, entryById } from '../src/cloud/atmosphere';

describe('cloud atmosphere collection data', () => {
  it('contains the first extreme collection set', () => {
    const extreme = ATMOSPHERE_ENTRIES.filter(entry => entry.rarity === 'extreme');
    expect(extreme.map(entry => entry.id)).toEqual([
      'xenon', 'carbonyl-sulfide', 'methyl-iodide', 'nitric-acid-trihydrate',
    ]);
  });

  it('keeps entries grouped by an existing cloud layer', () => {
    expect(entriesForLayer('h2').length).toBeGreaterThan(0);
    expect(entriesForLayer('n2').length).toBeGreaterThan(0);
    expect(entriesForLayer('o2').length).toBeGreaterThan(0);
  });

  it('looks up an entry without exposing a mutable registry', () => {
    expect(entryById('ozone')?.formula).toBe('O₃');
    expect(entryById('missing')).toBeUndefined();
  });
});
