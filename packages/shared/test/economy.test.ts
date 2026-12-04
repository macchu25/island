import { describe, expect, it } from 'vitest';
import {
  PlaceSchema, expeditionYield, ConditionPricesSchema, MeResponseSchema, SellRequestSchema, conditionFee, bestTrips, placeOption, senderMatches, tripBase, tripPlan,
  type ConditionPrices, type Place, type TripSender,
} from '../src';

const prices: ConditionPrices = {
  temperatureC: { '-78': 20, '25': 0, '200': 5, '450': 15, '1000': 40, '2500': 120 },
  pressureAtm: { '1': 0, '10': 10, '100': 40, '200': 80 },
  environment: { air: 0, water: 2, inert: 10 },
  activation: { none: 0, spark: 3, light: 3, electric: 10 },
  catalyst: { none: 0, Fe: 0, Pt: 0, V2O5: 0, MnO2: 0 },
};

describe('economy contracts', () => {
  it('conditionFee sums the five prices', () => {
    expect(conditionFee({ temperatureC: 25, pressureAtm: 1, catalyst: 'none', environment: 'air', activation: 'none' }, prices)).toBe(0);
    expect(conditionFee({ temperatureC: 1000, pressureAtm: 100, catalyst: 'Fe', environment: 'inert', activation: 'spark' }, prices)).toBe(93);
  });

  it('ConditionPricesSchema rejects a missing or extra temperature key', () => {
    expect(ConditionPricesSchema.safeParse(prices).success).toBe(true);
    const { '2500': _omit, ...missing } = prices.temperatureC;
    expect(ConditionPricesSchema.safeParse({ ...prices, temperatureC: missing }).success).toBe(false);
    expect(ConditionPricesSchema.safeParse({ ...prices, temperatureC: { ...prices.temperatureC, '3000': 1 } }).success).toBe(false);
  });

  it('MeResponseSchema requires coins', () => {
    const me = {
      player: { id: 'p', email: 'a@b.co', displayName: 'abc' },
      inventory: [], products: [], sessions: [], extractor: { nextClaimAt: null },
    };
    expect(MeResponseSchema.safeParse(me).success).toBe(false);
    expect(MeResponseSchema.safeParse({ ...me, coins: 0 }).success).toBe(true);
  });

  it('SellRequestSchema rejects count 0, -1, 1.5, 100', () => {
    for (const count of [0, -1, 1.5, 100]) expect(SellRequestSchema.safeParse({ chemicalId: 'h2', count }).success).toBe(false);
    expect(SellRequestSchema.safeParse({ chemicalId: 'h2', count: 99 }).success).toBe(true);
  });
});

describe('places', () => {
  const sand = { id: 'sand', name: 'Bãi cát', drops: [{ chemicalId: 'sio2', count: 4 }], durationS: 600, fee: 0, permitPrice: 0, bonusHabitat: 'quarry' as const };
  const gold = { id: 'gold', name: 'Sông đãi vàng', drops: [{ chemicalId: 'au', count: 2 }, { chemicalId: 'ag', count: 2 }], durationS: 1800, fee: 30, permitPrice: 150, bonusHabitat: 'metal' as const };
  it('PlaceSchema rejects empty drops and an unknown habitat', () => {
    expect(PlaceSchema.safeParse(sand).success).toBe(true);
    expect(PlaceSchema.safeParse({ ...sand, drops: [] }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...sand, bonusHabitat: 'moon' }).success).toBe(false);
  });
  it('expeditionYield adds 50% rounded down on a habitat match', () => {
    expect(expeditionYield(sand, 'quarry')).toEqual([{ chemicalId: 'sio2', count: 6 }]);
    expect(expeditionYield(sand, 'gas')).toEqual([{ chemicalId: 'sio2', count: 4 }]);
    expect(expeditionYield(gold, 'metal')).toEqual([{ chemicalId: 'au', count: 3 }, { chemicalId: 'ag', count: 3 }]);
  });
});

describe('tripPlan', () => {
  const place = (extra: Record<string, unknown>): Place => PlaceSchema.parse({
    id: 'p', name: 'P', drops: [{ chemicalId: 'he', count: 3 }], durationS: 1200, fee: 20, permitPrice: 0, bonusHabitat: 'noble', ...extra,
  });
  const chem = (id: string, kind: 'element' | 'compound', family: string, phaseAt25C: 'solid' | 'liquid' | 'gas'): TripSender => ({ id, kind, family, phaseAt25C });
  const he = chem('he', 'element', 'noble-gas', 'gas');
  const fe = chem('fe', 'element', 'transition-metal', 'solid');
  const c = chem('c', 'element', 'nonmetal', 'solid');
  const h2 = chem('h2', 'element', 'nonmetal', 'gas');
  const h2o = chem('h2o', 'compound', 'oxide', 'liquid');
  const none = new Set<string>();
  const iron = place({
    id: 'iron', drops: [{ chemicalId: 'fe2o3', count: 5 }], durationS: 900, fee: 10, bonusHabitat: 'metal',
    rule: { kind: 'choice', options: [
      { id: 'red', label: 'Vỉa đỏ', drops: [{ chemicalId: 'fe2o3', count: 5 }], durationS: 900, fee: 10 },
      { id: 'black', label: 'Vỉa đen', drops: [{ chemicalId: 'fe3o4', count: 5 }], durationS: 600, fee: 12 },
    ] },
  });
  const well = place({ rule: { kind: 'lab', labId: 'pressure', drops: [{ chemicalId: 'he', count: 5 }] } });
  const gold = place({
    id: 'gold', drops: [{ chemicalId: 'au', count: 2 }, { chemicalId: 'ag', count: 2 }], bonusHabitat: 'metal',
    rule: { kind: 'sender', match: { chemicalIds: ['h2o'] } },
  });
  const volcano = place({ id: 'volcano', drops: [{ chemicalId: 's8', count: 4 }], bonusHabitat: 'crystal', rule: { kind: 'gate', match: { phase: 'solid' } } });

  it('a place with no rule in its data behaves as before', () => {
    const plain = place({});
    expect(plain.rule).toEqual({ kind: 'none' });
    expect(plain.ruleText).toBe('');
    expect(plain.reason).toBe('');
    expect(tripPlan(plain, fe, undefined, none)).toEqual({ ok: true, optionId: null, drops: [{ chemicalId: 'he', count: 3 }], durationS: 1200, fee: 20, bonus: false, labApplied: false });
    expect(tripPlan(plain, he, undefined, none)).toMatchObject({ ok: true, drops: [{ chemicalId: 'he', count: 4 }], bonus: true });
  });

  it('a choice place: no option id means the first option', () => {
    expect(tripPlan(iron, c, undefined, none)).toEqual({ ok: true, optionId: 'red', drops: [{ chemicalId: 'fe2o3', count: 5 }], durationS: 900, fee: 10, bonus: false, labApplied: false });
  });
  it('a choice place: the chosen option gives its own drops, time and fee', () => {
    expect(tripPlan(iron, c, 'black', none)).toEqual({ ok: true, optionId: 'black', drops: [{ chemicalId: 'fe3o4', count: 5 }], durationS: 600, fee: 12, bonus: false, labApplied: false });
    expect(tripPlan(iron, fe, 'black', none)).toMatchObject({ drops: [{ chemicalId: 'fe3o4', count: 7 }], bonus: true });
  });
  it('an unknown option, or any option on a place without options, is refused', () => {
    expect(tripPlan(iron, c, 'nope', none)).toEqual({ ok: false, error: 'UNKNOWN_OPTION' });
    expect(tripPlan(well, he, 'red', none)).toEqual({ ok: false, error: 'UNKNOWN_OPTION' });
    expect(placeOption(iron, undefined)).toMatchObject({ id: 'red' });
    expect(placeOption(iron, 'black')).toMatchObject({ id: 'black' });
    expect(placeOption(iron, 'nope')).toBe('UNKNOWN');
    expect(placeOption(well, undefined)).toBeNull();
    expect(placeOption(well, 'red')).toBe('UNKNOWN');
  });

  it('a lab place gives the lab drops only when the lab is owned', () => {
    expect(tripPlan(well, fe, undefined, none)).toMatchObject({ drops: [{ chemicalId: 'he', count: 3 }], labApplied: false });
    expect(tripPlan(well, fe, undefined, new Set(['cold']))).toMatchObject({ drops: [{ chemicalId: 'he', count: 3 }], labApplied: false });
    expect(tripPlan(well, fe, undefined, new Set(['pressure']))).toMatchObject({ drops: [{ chemicalId: 'he', count: 5 }], labApplied: true, bonus: false });
    expect(tripPlan(well, he, undefined, new Set(['pressure']))).toMatchObject({ drops: [{ chemicalId: 'he', count: 7 }], labApplied: true, bonus: true });
  });

  it('a sender rule adds 50% once: never on top of the habitat bonus', () => {
    const base = [{ chemicalId: 'au', count: 2 }, { chemicalId: 'ag', count: 2 }];
    const plus = [{ chemicalId: 'au', count: 3 }, { chemicalId: 'ag', count: 3 }];
    expect(tripPlan(gold, h2o, undefined, none)).toMatchObject({ drops: plus, bonus: true });
    expect(tripPlan(gold, fe, undefined, none)).toMatchObject({ drops: plus, bonus: true });
    expect(tripPlan(gold, c, undefined, none)).toMatchObject({ drops: base, bonus: false });
    const both = place({ drops: [{ chemicalId: 'he', count: 4 }], rule: { kind: 'sender', match: { family: 'noble-gas' } } });
    expect(tripPlan(both, he, undefined, none)).toMatchObject({ drops: [{ chemicalId: 'he', count: 6 }] });
  });

  it('a gate refuses a sender that does not match', () => {
    expect(tripPlan(volcano, h2, undefined, none)).toEqual({ ok: false, error: 'SENDER_NOT_ALLOWED' });
    expect(tripPlan(volcano, h2o, undefined, none)).toEqual({ ok: false, error: 'SENDER_NOT_ALLOWED' });
    expect(tripPlan(volcano, c, undefined, none)).toMatchObject({ ok: true, drops: [{ chemicalId: 's8', count: 6 }] });
    expect(tripPlan(volcano, fe, undefined, none)).toMatchObject({ ok: true, drops: [{ chemicalId: 's8', count: 4 }] });
  });

  it('tripBase is the trip before any sender: option, lab drops, time and fee', () => {
    expect(tripBase(iron, 'black', none)).toEqual({ optionId: 'black', drops: [{ chemicalId: 'fe3o4', count: 5 }], durationS: 600, fee: 12, labApplied: false });
    expect(tripBase(iron, undefined, none)).toMatchObject({ optionId: 'red', fee: 10 });
    expect(tripBase(iron, 'nope', none)).toBe('UNKNOWN');
    expect(tripBase(well, undefined, new Set(['pressure']))).toEqual({ optionId: null, drops: [{ chemicalId: 'he', count: 5 }], durationS: 1200, fee: 20, labApplied: true });
    expect(tripBase(well, undefined, none)).toMatchObject({ drops: [{ chemicalId: 'he', count: 3 }], labApplied: false });
  });

  it('senderMatches covers the five match shapes', () => {
    expect(senderMatches({ phase: 'gas' }, he)).toBe(true);
    expect(senderMatches({ phase: 'gas' }, fe)).toBe(false);
    expect(senderMatches({ family: 'transition-metal' }, fe)).toBe(true);
    expect(senderMatches({ family: 'transition-metal' }, c)).toBe(false);
    expect(senderMatches({ kind: 'compound' }, h2o)).toBe(true);
    expect(senderMatches({ kind: 'compound' }, c)).toBe(false);
    expect(senderMatches({ habitat: 'spring' }, h2o)).toBe(true);
    expect(senderMatches({ habitat: 'spring' }, fe)).toBe(false);
    expect(senderMatches({ chemicalIds: ['h2o', 'c'] }, c)).toBe(true);
    expect(senderMatches({ chemicalIds: ['h2o'] }, fe)).toBe(false);
  });

  it('bestTrips lists every option with the lab owned and the bonus applied', () => {
    expect(bestTrips(iron)).toEqual([
      { fee: 10, drops: [{ chemicalId: 'fe2o3', count: 7 }] },
      { fee: 12, drops: [{ chemicalId: 'fe3o4', count: 7 }] },
    ]);
    // A lab place lists the trip without the lab too: lab drops may leave out (or give less of) a base drop.
    expect(bestTrips(well)).toEqual([
      { fee: 20, drops: [{ chemicalId: 'he', count: 4 }] },
      { fee: 20, drops: [{ chemicalId: 'he', count: 7 }] },
    ]);
    expect(bestTrips(place({}))).toEqual([{ fee: 20, drops: [{ chemicalId: 'he', count: 4 }] }]);
  });

  it('PlaceSchema refuses a one-option choice, duplicate option ids and a match with two keys', () => {
    const opt = (id: string) => ({ id, label: id, drops: [{ chemicalId: 'he', count: 1 }], durationS: 60, fee: 0 });
    const base = { id: 'p', name: 'P', drops: [{ chemicalId: 'he', count: 1 }], durationS: 60, fee: 0, permitPrice: 0, bonusHabitat: 'noble' };
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'choice', options: [opt('a'), opt('b')] } }).success).toBe(true);
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'choice', options: [opt('a')] } }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'choice', options: [opt('a'), opt('a')] } }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'gate', match: { phase: 'solid', kind: 'element' } } }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'gate', match: {} } }).success).toBe(false);
    expect(PlaceSchema.safeParse({ ...base, rule: { kind: 'teleport' } }).success).toBe(false);
  });
});
