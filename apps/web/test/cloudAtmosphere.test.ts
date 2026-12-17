import { describe, expect, it } from 'vitest';
import { ATMOSPHERE_ENTRIES, entriesForLayer, entryById } from '../src/cloud/atmosphere';
import { LEVELS, rollRareEncounter } from '../src/cloud/wind';

describe('cloud atmosphere collection data', () => {
  it('contains the first extreme collection set', () => {
    const extreme = ATMOSPHERE_ENTRIES.filter(entry => entry.rarity === 'extreme');
    expect(extreme.slice(0, 4).map(entry => entry.id)).toEqual([
      'xenon', 'carbonyl-sulfide', 'methyl-iodide', 'nitric-acid-trihydrate',
    ]);
    expect(extreme.length).toBeGreaterThanOrEqual(4);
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

  it('connects each cloud layer to a weather rule and atmosphere entries', () => {
    for (const stage of LEVELS) {
      expect(stage.weather).toBeTruthy();
      expect(stage.atmosphereIds.length).toBeGreaterThan(0);
      expect(stage.atmosphereIds.every(id => entryById(id))).toBe(true);
    }
  });

  it('uses the configured tier chance for bonus encounters', () => {
    expect(rollRareEncounter(0.35, () => 0.34)).toBe(true);
    expect(rollRareEncounter(0.35, () => 0.35)).toBe(false);
    expect(rollRareEncounter(0.1, () => 0.99)).toBe(false);
  });
});
