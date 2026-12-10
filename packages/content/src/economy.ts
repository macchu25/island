import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { maxRunsPerStart } from '@chemimon/chem-engine';
import {
  EconomySchema,
  bestTrips,
  senderMatches,
  PRESSURES_ATM,
  TEMPERATURES_C,
  ACTIVATIONS,
  CATALYSTS,
  ENVIRONMENTS,
  type Catalog,
  type ConditionPrices,
  type Economy,
  type RuleConditions,
} from '@chemimon/shared';
import { ContentLoadError, DEFAULT_DATA_DIR, type ContentIssue } from './load';
import type { IssueCode, ValidationIssue } from './validate';

const FILE = 'economy.yaml';

/** Loads data/economy.yaml (a YAML mapping). Throws ContentLoadError like loadCatalog. */
export function loadEconomy(opts: { dataDir?: string } = {}): Economy {
  const full = join(opts.dataDir ?? DEFAULT_DATA_DIR, FILE);
  const fail = (path: string, message: string): never => {
    throw new ContentLoadError([{ file: FILE, path, message }]);
  };
  if (!existsSync(full)) return fail('(root)', 'file not found');
  let doc: unknown;
  try {
    doc = parseYaml(readFileSync(full, 'utf8'));
  } catch (e) {
    return fail('(root)', `YAML parse error: ${(e as Error).message}`);
  }
  const r = EconomySchema.safeParse(doc);
  if (r.success) return r.data;
  const issues: ContentIssue[] = r.error.issues.map((i) => ({
    file: FILE,
    path: i.path.length ? i.path.map(String).join('.') : '(root)',
    message: i.message,
  }));
  throw new ContentLoadError(issues);
}

const minOf = (xs: number[]): number => Math.min(...xs);

/** Cheapest fee over every condition combination the rule accepts (dimensions are independent). */
export function cheapestRuleFee(rc: RuleConditions, p: ConditionPrices): number {
  const inRange = (v: number, r?: { min: number; max: number }) => !r || (v >= r.min && v <= r.max);
  const temp = minOf(
    TEMPERATURES_C.filter((v) => inRange(v, rc.temperatureC)).map((v) => p.temperatureC[`${v}`]),
  );
  const pres = minOf(
    PRESSURES_ATM.filter((v) => inRange(v, rc.pressureAtm)).map((v) => p.pressureAtm[`${v}`]),
  );
  const env = minOf((rc.environment ?? ENVIRONMENTS).map((v) => p.environment[v]));
  const cat = minOf((rc.catalyst ?? CATALYSTS).map((v) => p.catalyst[v]));
  const act = rc.activation !== undefined ? p.activation[rc.activation] : minOf(ACTIVATIONS.map((v) => p.activation[v]));
  return temp + pres + env + cat + act;
}

/**
 * Cheapest production cost per chemical (Bellman-Ford style relaxation over reviewed reactions).
 * The fee is paid once per breeding start, and one start can run the rule several times
 * (maxRunsPerStart), so each run carries fee / maxRuns. Rules that can never run are skipped.
 */
export function productionCosts(c: Catalog, e: Economy, extractorIds: readonly string[]): Map<string, number> {
  const p = e.conditionPrices;
  const free = new Set(extractorIds);
  const cost = new Map<string, number>(c.chemicals.map((x) => [x.id, free.has(x.id) ? 0 : Infinity]));
  // Place drops: a fee-0 trip gives its drops for free; a paid trip spreads its fee over its best yield
  // (every option of the place, its lab owned, +50% applied).
  for (const pl of e.places) {
    for (const trip of bestTrips(pl)) {
      const perDrop = trip.fee / trip.drops.reduce((s, d) => s + d.count, 0);
      for (const d of trip.drops) if (perDrop < (cost.get(d.chemicalId) ?? Infinity)) cost.set(d.chemicalId, perDrop);
    }
  }
  const rules = c.reactions
    .filter((r) => r.reviewed)
    .map((r) => ({ r, runs: maxRunsPerStart(r) }))
    .filter(({ runs }) => runs > 0)
    .map(({ r, runs }) => ({
      r,
      feePerRun: cheapestRuleFee(r.conditions, p) / runs,
      outSum: r.outputs.reduce((s, o) => s + o.coefficient, 0),
    }));
  let changed = true;
  while (changed) {
    changed = false;
    for (const { r, feePerRun, outSum } of rules) {
      const unit = (r.inputs.reduce((s, i) => s + i.coefficient * (cost.get(i.chemicalId) ?? Infinity), 0) + feePerRun) / outSum;
      for (const o of r.outputs) {
        if (unit < (cost.get(o.chemicalId) ?? Infinity)) {
          cost.set(o.chemicalId, unit);
          changed = true;
        }
      }
    }
  }
  return cost;
}

export function validateEconomy(c: Catalog, e: Economy, extractorIds: readonly string[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (code: IssueCode, ref: string, detail: string) => issues.push({ code, ref, detail });
  const ids = new Set(c.chemicals.map((x) => x.id));
  const free = new Set(extractorIds);
  const seenPlaces = new Set<string>();
  for (const pl of e.places) {
    if (seenPlaces.has(pl.id)) add('PLACE_DUPLICATE', pl.id, 'place id appears twice');
    seenPlaces.add(pl.id);
    const { rule } = pl;
    // Every list of drops the place can give, with the fee of the trip that gives it.
    const lists = [
      { fee: pl.fee, drops: pl.drops },
      ...(rule.kind === 'choice' ? rule.options.map((o) => ({ fee: o.fee, drops: o.drops })) : []),
      ...(rule.kind === 'lab' ? [{ fee: pl.fee, drops: rule.drops }] : []),
    ];
    const unknown = new Set<string>();
    for (const l of lists) {
      for (const d of l.drops) {
        if (!ids.has(d.chemicalId)) unknown.add(d.chemicalId);
        else if (l.fee === 0) free.add(d.chemicalId);
      }
    }
    for (const id of unknown) add('PLACE_DROP_UNKNOWN', pl.id, `drop "${id}" is not in the catalog`);
    if (rule.kind === 'choice') {
      const first = rule.options[0]!;
      const same = first.fee === pl.fee && first.durationS === pl.durationS && JSON.stringify(first.drops) === JSON.stringify(pl.drops);
      if (!same) add('PLACE_OPTION_MISMATCH', pl.id, `drops, durationS and fee of the place must equal its first option "${first.id}"`);
    }
    if (rule.kind === 'lab' && !e.labs.some((l) => l.id === rule.labId)) add('PLACE_LAB_UNKNOWN', pl.id, `lab "${rule.labId}" is not in economy.yaml`);
    if (rule.kind === 'sender' || rule.kind === 'gate') {
      const named = 'chemicalIds' in rule.match ? rule.match.chemicalIds.filter((id) => !ids.has(id)) : [];
      if (named.length > 0) add('PLACE_MATCH_UNKNOWN', pl.id, `match names "${named.join(', ')}", not in the catalog`);
    }
    if (rule.kind === 'gate') {
      if (pl.permitPrice === 0) add('PLACE_GATE_OPEN', pl.id, 'a place without a permit must take every monster');
      const reachable = c.chemicals.filter((x) => extractorIds.includes(x.id));
      if (!reachable.some((x) => senderMatches(rule.match, x))) add('PLACE_GATE_LOCKOUT', pl.id, 'the gate admits no chemical of the extractor');
    }
  }
  const costs = productionCosts(c, e, extractorIds);
  for (const id of ids) {
    const f = e.floorPrices[id];
    if (f === undefined) {
      add('FLOOR_MISSING', id, 'chemical has no floor price');
      continue;
    }
    if (free.has(id)) {
      if (f < 1 || f > 3) add('FLOOR_FREE_RANGE', id, `free chemical floor ${f} is not in 1..3`);
    } else {
      const cost = costs.get(id) ?? Infinity;
      // A floor is an integer >= 1, so a cost under 1 (naoh = 0.75) cannot be met; the bound is max(1, cost).
      if (Number.isFinite(cost) && f > Math.max(1, cost)) add('FLOOR_ABOVE_COST', id, `floor ${f} > cheapest production cost ${cost}`);
    }
  }
  const seenLabValue = new Map<string, string>();
  const known: Record<string, readonly (number | string)[]> = { temperatureC: TEMPERATURES_C, pressureAtm: PRESSURES_ATM, activation: ACTIVATIONS };
  for (const lab of e.labs) {
    for (const [dim, vals] of Object.entries(lab.unlocks)) {
      for (const v of (vals ?? []) as (number | string)[]) {
        if (!known[dim]?.includes(v)) add('LAB_UNKNOWN_VALUE', lab.id, `${dim} ${v} is not a condition value`);
        const key = `${dim}:${v}`;
        const prev = seenLabValue.get(key);
        if (prev !== undefined && prev !== lab.id) add('LAB_UNLOCK_OVERLAP', lab.id, `${dim} ${v} is also unlocked by ${prev}`);
        seenLabValue.set(key, lab.id);
      }
    }
  }
  for (const id of Object.keys(e.floorPrices)) {
    if (!ids.has(id)) add('FLOOR_UNKNOWN', id, 'floor price for a chemical not in the catalog');
  }
  return issues;
}
