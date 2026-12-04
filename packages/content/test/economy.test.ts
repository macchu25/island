import { describe, expect, it } from 'vitest';
import { EXTRACTOR_ELEMENTS, STARTER_ELEMENTS, PlaceSchema, habitatFor, expeditionYield, tripPlan, type Catalog, type ConditionPrices, type Economy, type Place, type ReactionDef } from '@chemimon/shared';
import { cheapestRuleFee, loadCatalog, loadEconomy, productionCosts, validateEconomy } from '../src/index';

const prices: ConditionPrices = {
  temperatureC: { '-78': 20, '25': 0, '200': 5, '450': 15, '1000': 40, '2500': 120 },
  pressureAtm: { '1': 0, '10': 10, '100': 40, '200': 80 },
  environment: { air: 0, water: 2, inert: 10 },
  activation: { none: 0, spark: 3, light: 3, electric: 10 },
  catalyst: { none: 0, Fe: 0, Pt: 0, V2O5: 0, MnO2: 0 },
};

const chem = (id: string) => ({ id, formula: id.toUpperCase(), name: id, kind: 'compound' as const, phaseAt25C: 'gas' as const, family: 'x' });
const rule = (id: string, inputs: [string, number][], outputs: [string, number][], conditions: ReactionDef['conditions']): ReactionDef => ({
  id,
  inputs: inputs.map(([chemicalId, coefficient]) => ({ chemicalId, coefficient })),
  outputs: outputs.map(([chemicalId, coefficient]) => ({ chemicalId, coefficient })),
  conditions,
  priority: 1,
  durationS: 10,
  source: 'x',
  reviewed: true,
} as ReactionDef);

describe('cheapestRuleFee', () => {
  it('picks the cheapest allowed value per dimension', () => {
    expect(cheapestRuleFee({ temperatureC: { min: 200, max: 450 } }, prices)).toBe(5);
    expect(cheapestRuleFee({ activation: 'spark' }, prices)).toBe(3);
    expect(cheapestRuleFee({}, prices)).toBe(0);
    expect(cheapestRuleFee({ environment: ['inert'] }, prices)).toBe(10);
  });
});

const eco: Economy = { starterCoins: 200, conditionPrices: prices, labs: [], catalystPrices: { Fe: 1, Pt: 1, V2O5: 1, MnO2: 1 }, floorPrices: {}, places: [] };

const cat: Catalog = {
  chemicals: ['a', 'b', 'c', 'd'].map(chem),
  monsters: [],
  reactions: [
    rule('r1', [['a', 1], ['b', 1]], [['c', 2]], { temperatureC: { min: 200, max: 200 } }),
    rule('r2', [['c', 1]], [['d', 1]], { temperatureC: { min: 450, max: 450 } }),
    rule('r3', [['a', 1], ['b', 1]], [['d', 1]], { temperatureC: { min: 1000, max: 1000 } }),
    rule('r4', [['a', 1]], [['d', 1]], { temperatureC: { min: -78, max: -78 } }),
  ],
};

// Every `cat` rule has coefficient-1 inputs and no ratio, so one start runs it 4 times (4 + 4 inputs) for one fee.
describe('productionCosts', () => {
  it('computes unit cost and picks the cheaper route', () => {
    const only12 = { ...cat, reactions: cat.reactions.slice(0, 2) };
    const m = productionCosts(only12, eco, ['a', 'b']);
    expect(m.get('a')).toBe(0);
    expect(m.get('c')).toBe(0.625); // (5 / 4 runs) / 2 outputs
    expect(m.get('d')).toBe(4.375); // 0.625 + 15 / 4 runs
    const all = productionCosts({ ...cat, reactions: cat.reactions.slice(0, 3) }, eco, ['a', 'b']);
    expect(all.get('d')).toBe(4.375); // route via c beats the 40 / 4 = 10 direct route
    expect(productionCosts(cat, eco, ['a', 'b']).get('d')).toBe(4.375); // 20 / 4 = 5 direct is worse
  });
  it('leaves unreachable chemicals at Infinity', () => {
    expect(productionCosts({ ...cat, reactions: [] }, eco, ['a', 'b']).get('c')).toBe(Infinity);
  });

  const one = (r: ReactionDef): Catalog => ({ ...cat, reactions: [r] });
  const hot = { temperatureC: { min: 1000, max: 1000 } };
  it('divides the fee by the runs one start allows: 40 Xu over 4 runs is 10 per unit', () => {
    // 4 a + 4 b at 1000 °C runs 4 times for one 40 Xu fee, so each d costs 10, not 40.
    expect(productionCosts(one(rule('x4', [['a', 1], ['b', 1]], [['d', 1]], hot)), eco, ['a', 'b']).get('d')).toBe(10);
  });
  it('counts fewer runs for bigger coefficients and drops rules that can never run', () => {
    expect(productionCosts(one(rule('x2', [['a', 2], ['b', 1]], [['d', 1]], hot)), eco, ['a', 'b']).get('d')).toBe(20); // 4 a / 2 = 2 runs
    expect(productionCosts(one(rule('x1', [['a', 3]], [['d', 1]], hot)), eco, ['a', 'b']).get('d')).toBe(40); // 4 a / 3 = 1 run
    expect(productionCosts(one(rule('x0', [['a', 5]], [['d', 1]], hot)), eco, ['a', 'b']).get('d')).toBe(Infinity); // 4 < 5: never runs
  });
  it('respects the ratio: a / b in 3..4 allows only 3 a + 1 b or 4 a + 1 b, so 1 run', () => {
    const r = { ...rule('xr', [['a', 1], ['b', 1]], [['d', 1]], hot), ratio: { min: 3, max: 4 } };
    expect(productionCosts(one(r), eco, ['a', 'b']).get('d')).toBe(40);
  });
  it('ignores unreviewed rules, even a cheaper one', () => {
    const free = { ...rule('draft', [['a', 1]], [['d', 1]], {}), reviewed: false };
    const m = productionCosts({ ...cat, reactions: [free, rule('x4', [['a', 1], ['b', 1]], [['d', 1]], hot)] }, eco, ['a', 'b']);
    expect(m.get('d')).toBe(10); // the 0 Xu draft route is not counted
    expect(productionCosts(one(free), eco, ['a', 'b']).get('d')).toBe(Infinity);
  });
});

describe('validateEconomy', () => {
  const good: Economy = { starterCoins: 200, conditionPrices: prices, labs: [], catalystPrices: { Fe: 1, Pt: 1, V2O5: 1, MnO2: 1 }, floorPrices: { a: 1, b: 3, c: 1, d: 4 }, places: [] };
  const codes = (e: Economy) => validateEconomy(cat, e, ['a', 'b']).map((i) => i.code);
  it('accepts a good economy', () => expect(codes(good)).toEqual([]));
  it('reports each code', () => {
    expect(codes({ ...good, floorPrices: { a: 1, b: 1, c: 1 } })).toEqual(['FLOOR_MISSING']);
    expect(codes({ ...good, floorPrices: { ...good.floorPrices, zz: 1 } })).toEqual(['FLOOR_UNKNOWN']);
    expect(codes({ ...good, floorPrices: { ...good.floorPrices, a: 4 } })).toEqual(['FLOOR_FREE_RANGE']);
    expect(codes({ ...good, floorPrices: { ...good.floorPrices, d: 5 } })).toEqual(['FLOOR_ABOVE_COST']); // cost 4.375
  });
});

describe('places', () => {
  const place = (id: string, drops: [string, number][], fee: number, extra: Record<string, unknown> = {}): Place => PlaceSchema.parse({ id, name: id, drops: drops.map(([chemicalId, count]) => ({ chemicalId, count })), durationS: 60, fee, permitPrice: 0, bonusHabitat: 'metal', ...extra });
  const good: Economy = { starterCoins: 200, conditionPrices: prices, labs: [], catalystPrices: { Fe: 1, Pt: 1, V2O5: 1, MnO2: 1 }, floorPrices: { a: 1, b: 3, c: 1, d: 1 }, places: [] };
  const run = (places: Economy['places'], floors = good.floorPrices) => validateEconomy(cat, { ...good, floorPrices: floors, places }, ['a', 'b']).map((i) => i.code);
  it('fee-0 place drop with floor 5 is FLOOR_FREE_RANGE', () => expect(run([place('p', [['c', 4]], 0)], { ...good.floorPrices, c: 5 })).toEqual(['FLOOR_FREE_RANGE']));
  it('paid place drop above fee/yield is FLOOR_ABOVE_COST', () => {
    // 10 / (floor(3*3/2) + floor(2*3/2)) = 10 / 7
    const iron = [place('iron', [['c', 3], ['d', 2]], 10)];
    expect(run(iron, { ...good.floorPrices, c: 2 })).toEqual(['FLOOR_ABOVE_COST']);
    expect(run(iron, { ...good.floorPrices, c: 1 })).toEqual([]);
    expect(productionCosts({ ...cat, reactions: [] }, { ...good, places: iron }, ['a', 'b']).get('c')).toBeCloseTo(10 / 7);
  });
  it('lab drops that leave out a base drop do not hide its cost: the trip without the lab still counts', () => {
    const labs: Economy['labs'] = [{ id: 'cold', name: 'L', unlocks: { temperatureC: [-78] }, price: 60 }];
    // Without the lab: 10 / floor(4*3/2) = 10/6 per c. The lab trip gives only d.
    const tower = [place('tower', [['c', 4]], 10, { rule: { kind: 'lab', labId: 'cold', drops: [{ chemicalId: 'd', count: 4 }] } })];
    const eco2 = { ...good, labs, places: tower };
    expect(productionCosts({ ...cat, reactions: [] }, eco2, ['a', 'b']).get('c')).toBeCloseTo(10 / 6);
    expect(validateEconomy(cat, { ...eco2, floorPrices: { ...good.floorPrices, c: 2 } }, ['a', 'b']).map((i) => i.code)).toContain('FLOOR_ABOVE_COST');
  });
  it('PLACE_DROP_UNKNOWN and PLACE_DUPLICATE', () => {
    expect(run([place('p', [['zz', 1]], 0)])).toEqual(['PLACE_DROP_UNKNOWN']);
    expect(run([place('p', [['c', 1]], 0), place('p', [['c', 1]], 0)])).toEqual(['PLACE_DUPLICATE']);
  });
});

describe('shipped data', () => {
  it('the shipped economy has 0 issues and the expected costs', () => {
    const c = loadCatalog();
    const e = loadEconomy();
    const costs = productionCosts(c, e, EXTRACTOR_ELEMENTS);
    expect(costs.get('si')).toBe(20); // via c_sio2_si
    expect(costs.get('fe2o3')).toBeCloseTo(10 / 7);
    expect(validateEconomy(c, e, EXTRACTOR_ELEMENTS)).toEqual([]);
  });
  it('the shipped economy.yaml is valid against the shipped catalog', () => {
    const c = loadCatalog();
    const e = loadEconomy();
    expect(e.starterCoins).toBe(200);
    expect(validateEconomy(c, e, EXTRACTOR_ELEMENTS)).toEqual([]);
  });
});

describe('place rules: checks', () => {
  const place = (id: string, drops: [string, number][], fee: number, extra: Record<string, unknown> = {}): Place => PlaceSchema.parse({ id, name: id, drops: drops.map(([chemicalId, count]) => ({ chemicalId, count })), durationS: 60, fee, permitPrice: 0, bonusHabitat: 'metal', ...extra });
  const good: Economy = { starterCoins: 200, conditionPrices: prices, labs: [{ id: 'cold', name: 'Phòng lạnh', unlocks: { temperatureC: [-78] }, price: 60 }], catalystPrices: { Fe: 1, Pt: 1, V2O5: 1, MnO2: 1 }, floorPrices: { a: 1, b: 3, c: 1, d: 1 }, places: [] };
  const run = (places: Economy['places'], floors = good.floorPrices) => validateEconomy(cat, { ...good, floorPrices: floors, places }, ['a', 'b']).map((i) => i.code);
  const opt = (id: string, drops: [string, number][], fee: number, durationS = 60) => ({ id, label: id, drops: drops.map(([chemicalId, count]) => ({ chemicalId, count })), durationS, fee });

  it('a lab rule must name a real lab', () => {
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'lab', labId: 'cold', drops: [{ chemicalId: 'c', count: 2 }] } })])).toEqual([]);
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'lab', labId: 'nolab', drops: [{ chemicalId: 'c', count: 2 }] } })])).toEqual(['PLACE_LAB_UNKNOWN']);
  });
  it('a match must name chemicals of the catalog', () => {
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'sender', match: { chemicalIds: ['a'] } } })])).toEqual([]);
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'sender', match: { chemicalIds: ['a', 'zz'] } } })])).toEqual(['PLACE_MATCH_UNKNOWN']);
  });
  it('the place-level drops, time and fee must equal the first option', () => {
    expect(run([place('p', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 4]], 0), opt('l', [['c', 9]], 0, 600)] } })])).toEqual([]);
    expect(run([place('p', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 5]], 0), opt('l', [['c', 9]], 0)] } })])).toEqual(['PLACE_OPTION_MISMATCH']);
    expect(run([place('p', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 4]], 0, 61), opt('l', [['c', 9]], 0)] } })])).toEqual(['PLACE_OPTION_MISMATCH']);
    expect(run([place('p', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 4]], 1), opt('l', [['c', 9]], 0)] } })])).toEqual(['PLACE_OPTION_MISMATCH']);
  });
  it('option and lab drops must be in the catalog', () => {
    expect(run([place('p', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 4]], 0), opt('l', [['zz', 9]], 0)] } })])).toEqual(['PLACE_DROP_UNKNOWN']);
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'lab', labId: 'cold', drops: [{ chemicalId: 'zz', count: 2 }] } })])).toEqual(['PLACE_DROP_UNKNOWN']);
  });
  it('a gate needs a permit place and must admit a chemical every player can get', () => {
    // every fixture chemical is a gas compound; `a` and `b` are the free ones
    expect(run([place('p', [['c', 1]], 0, { permitPrice: 10, rule: { kind: 'gate', match: { phase: 'gas' } } })])).toEqual([]);
    expect(run([place('p', [['c', 1]], 0, { rule: { kind: 'gate', match: { phase: 'gas' } } })])).toEqual(['PLACE_GATE_OPEN']);
    expect(run([place('p', [['c', 1]], 0, { permitPrice: 10, rule: { kind: 'gate', match: { phase: 'solid' } } })])).toEqual(['PLACE_GATE_LOCKOUT']);
    expect(run([place('p', [['c', 1]], 0, { permitPrice: 10, rule: { kind: 'gate', match: { chemicalIds: ['d'] } } })])).toEqual(['PLACE_GATE_LOCKOUT']);
  });
  it('the cost of a drop is the cheapest over every option, with the lab owned', () => {
    const copper = [place('copper', [['c', 4]], 10, { rule: { kind: 'choice', options: [opt('shallow', [['c', 4]], 10), opt('deep', [['c', 12]], 25)] } })];
    expect(productionCosts({ ...cat, reactions: [] }, { ...good, places: copper }, ['a', 'b']).get('c')).toBeCloseTo(25 / 18);
    const well = [place('well', [['c', 3]], 20, { rule: { kind: 'lab', labId: 'cold', drops: [{ chemicalId: 'c', count: 5 }] } })];
    expect(productionCosts({ ...cat, reactions: [] }, { ...good, places: well }, ['a', 'b']).get('c')).toBeCloseTo(20 / 7);
  });
  it('a drop of any fee-0 option is a free chemical', () => {
    const salt = [place('salt', [['c', 4]], 0, { rule: { kind: 'choice', options: [opt('s', [['c', 4]], 0), opt('l', [['d', 9]], 0)] } })];
    expect(run(salt, { ...good.floorPrices, d: 5 })).toEqual(['FLOOR_FREE_RANGE']);
    expect(run(salt, { ...good.floorPrices, d: 3 })).toEqual([]);
  });
});

describe('place rules: shipped data', () => {
  const c = loadCatalog();
  const e = loadEconomy();
  const byId = (id: string) => e.places.find((p) => p.id === id)!;
  const chem = (id: string) => c.chemicals.find((x) => x.id === id)!;
  const none = new Set<string>();
  /** The 8 places as they were before the rules (2026-12-03). */
  const before: Record<string, { drops: [string, number][]; bonusHabitat: string; durationS: number; fee: number }> = {
    sand: { drops: [['sio2', 4]], bonusHabitat: 'quarry', durationS: 600, fee: 0 },
    salt: { drops: [['nacl', 4]], bonusHabitat: 'spring', durationS: 600, fee: 0 },
    iron: { drops: [['fe2o3', 3], ['fe3o4', 2]], bonusHabitat: 'metal', durationS: 900, fee: 10 },
    copper: { drops: [['cuo', 4]], bonusHabitat: 'metal', durationS: 900, fee: 10 },
    air: { drops: [['n2', 2], ['o2', 2], ['ar', 1], ['ne', 1]], bonusHabitat: 'gas', durationS: 1200, fee: 20 },
    well: { drops: [['he', 3]], bonusHabitat: 'noble', durationS: 1200, fee: 20 },
    gold: { drops: [['au', 2], ['ag', 2]], bonusHabitat: 'metal', durationS: 1800, fee: 30 },
    volcano: { drops: [['s8', 4]], bonusHabitat: 'crystal', durationS: 1800, fee: 30 },
  };

  it('each place has the rule kind of the design', () => {
    expect(e.places.map((p) => `${p.id}:${p.rule.kind}`)).toEqual([
      'sand:none', 'salt:choice', 'iron:choice', 'copper:choice', 'air:lab', 'well:lab', 'gold:sender', 'volcano:gate',
    ]);
    expect(byId('air').rule).toMatchObject({ labId: 'cold' });
    expect(byId('well').rule).toMatchObject({ labId: 'pressure' });
    expect(byId('gold').rule).toMatchObject({ match: { chemicalIds: ['h2o'] } });
    expect(byId('volcano').rule).toMatchObject({ match: { phase: 'solid' } });
  });
  it('each place states its rule and its reason', () => {
    for (const p of e.places) {
      expect(p.ruleText, p.id).not.toBe('');
      expect(p.reason, p.id).not.toBe('');
    }
  });
  it('the design numbers', () => {
    const plan = (place: string, sender: string, option?: string, labs: string[] = []) => tripPlan(byId(place), chem(sender), option, new Set(labs));
    expect(plan('salt', 'c', 'long')).toMatchObject({ drops: [{ chemicalId: 'nacl', count: 12 }], durationS: 3600, fee: 0 });
    expect(plan('iron', 'c', 'black')).toMatchObject({ drops: [{ chemicalId: 'fe3o4', count: 5 }], durationS: 900, fee: 10 });
    expect(plan('iron', 'c')).toMatchObject({ optionId: 'red', drops: [{ chemicalId: 'fe2o3', count: 5 }] });
    expect(plan('copper', 'c', 'deep')).toMatchObject({ drops: [{ chemicalId: 'cuo', count: 10 }], durationS: 1800, fee: 25 });
    expect(plan('air', 'c', undefined, ['cold'])).toMatchObject({ drops: [{ chemicalId: 'n2', count: 2 }, { chemicalId: 'o2', count: 2 }, { chemicalId: 'ar', count: 2 }, { chemicalId: 'ne', count: 2 }] });
    expect(plan('air', 'h2', undefined, ['cold'])).toMatchObject({ drops: [{ chemicalId: 'n2', count: 3 }, { chemicalId: 'o2', count: 3 }, { chemicalId: 'ar', count: 3 }, { chemicalId: 'ne', count: 3 }] });
    expect(plan('well', 'ne', undefined, ['pressure'])).toMatchObject({ drops: [{ chemicalId: 'he', count: 7 }] });
    expect(plan('gold', 'h2o')).toMatchObject({ drops: [{ chemicalId: 'au', count: 3 }, { chemicalId: 'ag', count: 3 }] });
    expect(plan('volcano', 'h2o')).toEqual({ ok: false, error: 'SENDER_NOT_ALLOWED' });
  });
  it('no species that may enter a place brings back less than before (first option, no lab)', () => {
    let refused = 0;
    for (const p of e.places) {
      const old = before[p.id]!;
      expect(p.bonusHabitat, p.id).toBe(old.bonusHabitat);
      expect(p.durationS, p.id).toBe(old.durationS);
      expect(p.fee, p.id).toBe(old.fee);
      for (const sender of c.chemicals) {
        const was = expeditionYield({ drops: old.drops.map(([chemicalId, count]) => ({ chemicalId, count })), bonusHabitat: old.bonusHabitat as Place['bonusHabitat'] }, habitatFor(sender));
        const now = tripPlan(p, sender, undefined, none);
        if (!now.ok) {
          expect(p.id, `${sender.id} refused at ${p.id}`).toBe('volcano');
          refused++;
          continue;
        }
        const total = (xs: { count: number }[]) => xs.reduce((s, d) => s + d.count, 0);
        expect(total(now.drops), `${sender.id} at ${p.id}`).toBeGreaterThanOrEqual(total(was));
        if (p.id === 'iron') continue; // iron is compared by total: one seam per trip
        for (const d of was) expect(now.drops.find((x) => x.chemicalId === d.chemicalId)?.count ?? 0, `${sender.id} at ${p.id}: ${d.chemicalId}`).toBeGreaterThanOrEqual(d.count);
      }
    }
    expect(refused).toBe(c.chemicals.filter((x) => x.phaseAt25C !== 'solid').length);
  });
  it('a new player is never locked out: the 6 starters enter the 4 open places, and C and Na enter the volcano', () => {
    for (const id of STARTER_ELEMENTS) for (const place of ['sand', 'salt', 'iron', 'copper']) expect(tripPlan(byId(place), chem(id), undefined, none).ok, `${id} at ${place}`).toBe(true);
    for (const id of ['c', 'na']) expect(tripPlan(byId('volcano'), chem(id), undefined, none).ok, id).toBe(true);
  });
  it('the costs under the rules', () => {
    const costs = productionCosts(c, e, EXTRACTOR_ELEMENTS);
    expect(costs.get('he')).toBeCloseTo(20 / 7);
    expect(costs.get('ar')).toBeCloseTo(20 / 12);
    expect(costs.get('ne')).toBeCloseTo(20 / 12);
    expect(costs.get('cuo')).toBeCloseTo(10 / 6);
    expect(e.floorPrices).toMatchObject({ he: 2, ar: 1, ne: 1 });
  });
});
