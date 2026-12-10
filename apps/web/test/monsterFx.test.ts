import { describe, expect, it } from 'vitest';
import { atomsOf, DROPS, fxSlots, fxSpecFor, MAX_ATOMS, MOTES, PUFFS } from '../src/monsters/fx';

describe('atomsOf', () => {
  it('gives one entry per atom of the formula', () => {
    expect(atomsOf('H2')).toEqual(['H', 'H']);
    expect(atomsOf('He')).toEqual(['He']);
    expect(atomsOf('CO2').sort()).toEqual(['C', 'O', 'O']);
    expect(atomsOf('Mg(OH)2').sort()).toEqual(['H', 'H', 'Mg', 'O', 'O']);
    expect(atomsOf('NaHCO3')).toHaveLength(6);
  });
  it('caps at MAX_ATOMS and survives a bad formula', () => {
    expect(atomsOf('S8')).toHaveLength(8);
    expect(atomsOf('C60')).toHaveLength(MAX_ATOMS);
    expect(atomsOf('not a formula')).toEqual([]);
  });
});

describe('fxSpecFor / fxSlots', () => {
  const m = { color: '#9AD8FF' };
  it('takes the phase and the atoms from the chemical, the colour from the monster', () => {
    expect(fxSpecFor({ formula: 'H2', phaseAt25C: 'gas' }, m)).toEqual({ atoms: ['H', 'H'], phase: 'gas', color: '#9AD8FF' });
  });
  it('a gas gets motes and puffs, a liquid gets drops, a solid gets neither', () => {
    expect(fxSlots(fxSpecFor({ formula: 'H2', phaseAt25C: 'gas' }, m))).toBe(1 + 2 + MOTES + PUFFS);
    expect(fxSlots(fxSpecFor({ formula: 'H2O', phaseAt25C: 'liquid' }, m))).toBe(1 + 3 + DROPS);
    expect(fxSlots(fxSpecFor({ formula: 'Fe', phaseAt25C: 'solid' }, m))).toBe(1 + 1);
  });
});
