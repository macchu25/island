import { z } from 'zod';
import { ACTIVATIONS, CATALYSTS, ENVIRONMENTS, PRESSURES_ATM, TEMPERATURES_C, ActivationSchema, PressureSchema, TemperatureSchema, type Catalyst, type Conditions } from './conditions';
import { ChemicalIdSchema, type ChemicalDef, type StackCount } from './domain';
import { HABITAT_IDS, habitatFor, type HabitatId } from './habitat';

const price = z.number().int().nonnegative();

/** Strict record: keys must be exactly `keys`, each an integer price >= 0. */
const priceMap = <K extends string>(keys: readonly K[]) =>
  z.strictObject(Object.fromEntries(keys.map((k) => [k, price])) as Record<K, typeof price>);

export const ConditionPricesSchema = z.strictObject({
  temperatureC: priceMap(TEMPERATURES_C.map(String) as `${(typeof TEMPERATURES_C)[number]}`[]),
  pressureAtm: priceMap(PRESSURES_ATM.map(String) as `${(typeof PRESSURES_ATM)[number]}`[]),
  environment: priceMap(ENVIRONMENTS),
  activation: priceMap(ACTIVATIONS),
  catalyst: priceMap(CATALYSTS),
});
export type ConditionPrices = z.infer<typeof ConditionPricesSchema>;

const DropSchema = z.object({ chemicalId: ChemicalIdSchema, count: z.number().int().min(1) });

/** Who a `sender` or `gate` rule is about: exactly one key, and only fields every chemical already has. */
export const SenderMatchSchema = z.union([
  z.strictObject({ phase: z.enum(['solid', 'liquid', 'gas']) }),
  z.strictObject({ family: z.string().min(1) }),
  z.strictObject({ kind: z.enum(['element', 'compound']) }),
  z.strictObject({ habitat: z.enum(HABITAT_IDS) }),
  z.strictObject({ chemicalIds: z.array(ChemicalIdSchema).min(1) }),
]);
export type SenderMatch = z.infer<typeof SenderMatchSchema>;

export const PlaceOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  drops: z.array(DropSchema).min(1),
  durationS: z.number().int().min(1),
  fee: price,
});
export type PlaceOption = z.infer<typeof PlaceOptionSchema>;

/** A place's own rule. `none` is today's behaviour; the place's `bonusHabitat` +50% applies under every kind. */
export const PlaceRuleSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('none') }),
  z.strictObject({
    kind: z.literal('choice'),
    options: z.array(PlaceOptionSchema).min(2).refine((o) => new Set(o.map((x) => x.id)).size === o.length, 'option ids must be unique'),
  }),
  z.strictObject({ kind: z.literal('lab'), labId: z.string().min(1), drops: z.array(DropSchema).min(1) }),
  z.strictObject({ kind: z.literal('sender'), match: SenderMatchSchema }),
  z.strictObject({ kind: z.literal('gate'), match: SenderMatchSchema }),
]);
export type PlaceRule = z.infer<typeof PlaceRuleSchema>;

export const PlaceSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  drops: z.array(DropSchema).min(1),
  durationS: z.number().int().min(1),
  fee: price,
  permitPrice: price,
  bonusHabitat: z.enum(HABITAT_IDS),
  rule: PlaceRuleSchema.default({ kind: 'none' }),
  /** The rule in one Vietnamese sentence, and the real-world reason behind it (content, owner-approved). */
  ruleText: z.string().default(''),
  reason: z.string().default(''),
});
export type Place = z.infer<typeof PlaceSchema>;

export const LabSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  unlocks: z.object({
    temperatureC: z.array(TemperatureSchema).optional(),
    pressureAtm: z.array(PressureSchema).optional(),
    activation: z.array(ActivationSchema).optional(),
  }),
  price: z.number().int().min(1),
});
export type Lab = z.infer<typeof LabSchema>;

const NON_FREE_CATALYSTS = CATALYSTS.filter((c): c is Exclude<Catalyst, 'none'> => c !== 'none');
export const CatalystPricesSchema = z.strictObject(
  Object.fromEntries(NON_FREE_CATALYSTS.map((k) => [k, z.number().int().min(1)])) as Record<Exclude<Catalyst, 'none'>, z.ZodNumber>,
);

export const EconomySchema = z.object({
  starterCoins: price,
  conditionPrices: ConditionPricesSchema,
  floorPrices: z.record(ChemicalIdSchema, z.number().int().min(1)),
  places: z.array(PlaceSchema),
  labs: z.array(LabSchema),
  catalystPrices: CatalystPricesSchema,
});
export type Economy = z.infer<typeof EconomySchema>;

export function conditionFee(c: Conditions, p: ConditionPrices): number {
  return (
    p.temperatureC[String(c.temperatureC) as keyof ConditionPrices['temperatureC']] +
    p.pressureAtm[String(c.pressureAtm) as keyof ConditionPrices['pressureAtm']] +
    p.environment[c.environment] +
    p.activation[c.activation] +
    p.catalyst[c.catalyst]
  );
}

/** Drops of one trip, in the place's declared order. +50% (rounded down) when the monster's habitat matches. */
export function expeditionYield(place: Pick<Place, 'drops' | 'bonusHabitat'>, monsterHabitat: HabitatId): StackCount[] {
  return monsterHabitat === place.bonusHabitat ? plusHalf(place.drops) : place.drops.map((d) => ({ chemicalId: d.chemicalId, count: d.count }));
}

const plusHalf = (drops: readonly StackCount[]): StackCount[] => drops.map((d) => ({ chemicalId: d.chemicalId, count: Math.floor((d.count * 3) / 2) }));

export type TripSender = Pick<ChemicalDef, 'id' | 'kind' | 'family' | 'phaseAt25C'>;

export function senderMatches(match: SenderMatch, sender: TripSender): boolean {
  if ('phase' in match) return sender.phaseAt25C === match.phase;
  if ('family' in match) return sender.family === match.family;
  if ('kind' in match) return sender.kind === match.kind;
  if ('habitat' in match) return habitatFor(sender) === match.habitat;
  return match.chemicalIds.includes(sender.id);
}

/**
 * The option a trip uses. A choice place with no id given uses its first option (a tab opened before the rules
 * existed sends none). `null`: the place has no options. `'UNKNOWN'`: a bad id, or any id on a place without options.
 */
export function placeOption(place: Place, optionId: string | undefined): PlaceOption | null | 'UNKNOWN' {
  if (place.rule.kind !== 'choice') return optionId === undefined ? null : 'UNKNOWN';
  if (optionId === undefined) return place.rule.options[0]!;
  return place.rule.options.find((o) => o.id === optionId) ?? 'UNKNOWN';
}

export type TripBase = { optionId: string | null; drops: StackCount[]; durationS: number; fee: number; labApplied: boolean };

/** A trip before any sender: the option's (or the place's) drops, time and fee, with the lab rule's drops when that lab is owned. */
export function tripBase(place: Place, optionId: string | undefined, ownedLabIds: ReadonlySet<string>): TripBase | 'UNKNOWN' {
  const option = placeOption(place, optionId);
  if (option === 'UNKNOWN') return 'UNKNOWN';
  const { rule } = place;
  const labApplied = rule.kind === 'lab' && ownedLabIds.has(rule.labId);
  const from = option ?? place;
  return {
    optionId: option?.id ?? null,
    drops: (labApplied ? rule.drops : from.drops).map((d) => ({ chemicalId: d.chemicalId, count: d.count })),
    durationS: from.durationS,
    fee: from.fee,
    labApplied,
  };
}

export type TripPlan =
  | { ok: false; error: 'UNKNOWN_OPTION' | 'SENDER_NOT_ALLOWED' }
  | ({ ok: true; bonus: boolean } & TripBase);

/**
 * What one trip costs and brings back: the single rule calculation, shared by the server (at send time), the place
 * card (preview) and the content cost check. Order: base drops (the place's, or the chosen option's), then the lab
 * rule's drops when that lab is owned, then +50% (rounded down per drop) for the place's habitat OR a sender-rule
 * match: one bonus at most. A gate refuses the sender before anything is computed.
 */
export function tripPlan(place: Place, sender: TripSender, optionId: string | undefined, ownedLabIds: ReadonlySet<string>): TripPlan {
  const base = tripBase(place, optionId, ownedLabIds);
  if (base === 'UNKNOWN') return { ok: false, error: 'UNKNOWN_OPTION' };
  const { rule } = place;
  if (rule.kind === 'gate' && !senderMatches(rule.match, sender)) return { ok: false, error: 'SENDER_NOT_ALLOWED' };
  const bonus = habitatFor(sender) === place.bonusHabitat || (rule.kind === 'sender' && senderMatches(rule.match, sender));
  return { ok: true, ...base, drops: bonus ? plusHalf(base.drops) : base.drops, bonus };
}

/**
 * Every trip a place can give, +50% applied: one entry per option of a choice place; for a lab place the trip without
 * the lab and the trip with it (lab drops may leave out, or give less of, a base drop); else the place's own trip.
 */
export function bestTrips(place: Place): { fee: number; drops: StackCount[] }[] {
  const { rule } = place;
  if (rule.kind === 'choice') return rule.options.map((o) => ({ fee: o.fee, drops: plusHalf(o.drops) }));
  const own = { fee: place.fee, drops: plusHalf(place.drops) };
  return rule.kind === 'lab' ? [own, { fee: place.fee, drops: plusHalf(rule.drops) }] : [own];
}
