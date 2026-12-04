# Mining rules (Lát A) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Each of the 8 mining places gets its own rule (none, choice, lab, sender, gate), playable in the existing dock panel.

**Architecture:** Rules are data on each place in `economy.yaml`. One pure function in `packages/shared` turns (place, sender, option, owned labs) into a trip plan; the API uses it at send time, the web card uses it for the preview, and the content cost check uses its best case. The stored-result model of trips is unchanged.

**Tech Stack:** TypeScript, zod 4, Hono, Prisma 7 + PostgreSQL 16, React 19, vitest, Playwright.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md`, sections 2, 3 and 5. Lát B (the 3D island, section 6) gets its own plan after this one.

## Global Constraints

- A trip's result, duration and fee are computed at send time and stored; collect replays them. No randomness, nothing depends on collect time.
- Rules use only fields every chemical already has: `phaseAt25C`, `family`, `kind`, habitat (`habitatFor`), or a list of chemical ids.
- At most one +50 % per trip: the place's `bonusHabitat` OR a `sender` rule match. `Math.floor((count * 3) / 2)` per drop.
- Order of calculation: base drops (place, or the chosen option) → `lab` rule replaces the drops when the lab is owned → +50 %. Duration and fee come from the place or the chosen option.
- A missing `optionId` on a `choice` place means the first option.
- Check order on send: place exists → unlocked → option valid → owns the monster → sender passes the gate → free slot → Xu ≥ fee.
- No species that may enter a place brings back less than today with the first option and no lab (iron: compare the total). The volcano gate is the one intended exception.
- Every number and every Vietnamese sentence of a rule lives in `packages/content/data/economy.yaml`.
- Commits use the repo-local identity only. No merge, no push.
- Do not run the e2e suite while ports 3111 / 5183 are in use by another session; wait for them.

## Review Focus

1. A tab opened before the deploy sends no `optionId` to a `choice` place: the trip must start with the first option, not fail.
2. A player buys the lab while a trip is running: the running trip keeps its stored result; only the next trip gets the lab drops.
3. Two trips at the same place with different options: each row in the trip list names its own option.
4. A gated monster: the refusal must cost nothing (no Xu, no monster, no slot) and the tray must not offer it as clickable.
5. A place whose `rule` is absent in data (fixtures, old content): it behaves exactly as today.

---

### Task 1: Rule schema and the trip-plan function (shared)

**Files:**
- Modify: `packages/shared/src/economy.ts`
- Modify: `packages/shared/src/api.ts` (request and view)
- Test: `packages/shared/test/economy.test.ts`, `packages/shared/test/api.test.ts`

**Interfaces (Produces):**

```ts
export const SenderMatchSchema: z.ZodType<SenderMatch>;
export type SenderMatch =
  | { phase: 'solid' | 'liquid' | 'gas' } | { family: string } | { kind: 'element' | 'compound' }
  | { habitat: HabitatId } | { chemicalIds: string[] };            // exactly one key (strict objects)
export type PlaceOption = { id: string; label: string; drops: StackCount[]; durationS: number; fee: number };
export type PlaceRule =
  | { kind: 'none' }
  | { kind: 'choice'; options: PlaceOption[] }                      // length >= 2, unique ids
  | { kind: 'lab'; labId: string; drops: StackCount[] }
  | { kind: 'sender'; match: SenderMatch }
  | { kind: 'gate'; match: SenderMatch };
// PlaceSchema gains: rule (default { kind: 'none' }), ruleText (default ''), reason (default '')
export type TripSender = Pick<ChemicalDef, 'id' | 'kind' | 'family' | 'phaseAt25C'>;
export function senderMatches(match: SenderMatch, sender: TripSender): boolean;
/** undefined optionId on a choice place = first option; null = the place has no options; 'UNKNOWN' = bad id (also any id on a non-choice place). */
export function placeOption(place: Place, optionId: string | undefined): PlaceOption | null | 'UNKNOWN';
export type TripPlan =
  | { ok: false; error: 'UNKNOWN_OPTION' | 'SENDER_NOT_ALLOWED' }
  | { ok: true; optionId: string | null; drops: StackCount[]; durationS: number; fee: number; bonus: boolean; labApplied: boolean };
export function tripPlan(place: Place, sender: TripSender, optionId: string | undefined, ownedLabIds: ReadonlySet<string>): TripPlan;
/** Every (fee, best drops) a place can give: one entry per option (or one for the place), lab owned, +50 % applied. For the content cost check. */
export function bestTrips(place: Place): { fee: number; drops: StackCount[] }[];
// api.ts
ExpeditionStartRequestSchema: { placeId, chemicalId, optionId?: string (min 1) }
ExpeditionViewSchema: adds optionId: string | null (default null)
```

- [ ] **Step 1: failing tests** in `packages/shared/test/economy.test.ts`, one `describe('tripPlan')` with fixtures built in the test (a place per rule kind). Assertions:
  - no rule, non-matching sender: place drops, `bonus: false`, `optionId: null`; habitat-matching sender: every count `floor(n*3/2)`, `bonus: true`.
  - choice `[{id:'red', drops:[fe2o3×5], durationS:900, fee:10}, {id:'black', drops:[fe3o4×5], ...}]`: `undefined` → `red`; `'black'` → fe3o4×5 and `optionId: 'black'`; `'x'` → `{ ok:false, error:'UNKNOWN_OPTION' }`; an option's own `durationS` and `fee` are returned.
  - `optionId: 'red'` on a place without options → `UNKNOWN_OPTION`.
  - lab `{labId:'pressure', drops:[he×5]}`: without the lab he×3, `labApplied:false`; with it he×5; with it and a noble sender he×7.
  - sender `{match:{chemicalIds:['h2o']}}` on a place whose bonusHabitat is metal: h2o → +50 %; a metal → +50 %; a chemical that is neither → base. Never ×2.25.
  - gate `{match:{phase:'solid'}}`: gas sender → `SENDER_NOT_ALLOWED`; solid sender → ok.
  - `senderMatches` for each of the 5 match shapes.
  - `bestTrips`: the choice place gives 2 entries with their own fees; the lab place gives the lab drops ×1.5.
  - `PlaceSchema.parse` of a place with no `rule` gives `rule.kind === 'none'`; a choice rule with 1 option or duplicate option ids fails; a match with two keys fails.
- [ ] **Step 2:** `pnpm vitest run packages/shared` → the new tests fail.
- [ ] **Step 3:** implement in `packages/shared/src/economy.ts`. `expeditionYield` stays exported (the bonus arithmetic lives there). Add `optionId` to the two api schemas; add one case each to `packages/shared/test/api.test.ts` (request without and with `optionId`; view without `optionId` parses to `null`).
- [ ] **Step 4:** `pnpm vitest run packages/shared` → all pass. `pnpm typecheck` will fail in other packages until Task 2 and 3 (fixtures typed as `Economy`); fix the fixture type errors here by adding `rule: { kind: 'none' }, ruleText: '', reason: ''` only where the compiler demands it.
- [ ] **Step 5:** commit `feat(shared): place rules (choice, lab, sender, gate) and one trip-plan function`.

### Task 2: Content: rules for the 8 places, checks, floors

**Files:**
- Modify: `packages/content/data/economy.yaml`, `packages/content/src/economy.ts`, `packages/content/src/validate.ts` (issue codes)
- Test: `packages/content/test/economy.test.ts`

**Interfaces:** Consumes `tripPlan`, `bestTrips`, `senderMatches` from Task 1.

- [ ] **Step 1: failing tests** in `packages/content/test/economy.test.ts`:
  - the shipped economy validates with 0 issues;
  - shipped rule kinds: sand none, salt choice, iron choice, copper choice, air lab (`cold`), well lab (`pressure`), gold sender (`chemicalIds: [h2o]`), volcano gate (`phase: solid`);
  - every place has a non-empty `ruleText` and `reason` except `sand` (`ruleText` may describe "no rule"; both non-empty is fine too: assert `reason` non-empty for all 8);
  - "never less than today": a table of today's drops per place is written in the test (the 8 rows of the old yaml); for every catalog chemical and every place, `tripPlan(place, chem, undefined, new Set())` is either `SENDER_NOT_ALLOWED` (volcano only) or has total count ≥ today's total with the same habitat bonus, and for every place except `iron` each of today's drops is present with count ≥ today's;
  - starter walk-through: each of h2, o2, c, n2, na, cl2 is allowed at sand, salt, iron and copper; c and na are allowed at the volcano;
  - new issue codes fire on broken fixtures: `PLACE_LAB_UNKNOWN`, `PLACE_MATCH_UNKNOWN` (unknown chemical id in a match), `PLACE_OPTION_MISMATCH` (place-level drops / durationS / fee differ from the first option), `PLACE_GATE_OPEN` (gate on a place with `permitPrice: 0`), `PLACE_GATE_LOCKOUT` (gate admits no starter or extractor chemical), `PLACE_DROP_UNKNOWN` also for option and lab drops;
  - `productionCosts`: he = 20 / 7, ar = 20 / 12, cuo = min(10 / 6, 25 / 15).
- [ ] **Step 2:** run, see them fail.
- [ ] **Step 3:** yaml. Exact values (spec 5.2):

```yaml
- sand: rule { kind: none }; ruleText "Không có luật riêng: quái nào cũng đi được."; reason "Cát thạch anh nằm sẵn trên bãi."
- salt: choice [ { id: short, label: Phơi ngắn, drops: nacl 4, durationS: 600, fee: 0 }, { id: long, label: Phơi dài, drops: nacl 12, durationS: 3600, fee: 0 } ]
        ruleText "Chọn phơi ngắn hoặc phơi dài."; reason "Nước bay hơi thì muối ở lại. Phơi lâu được nhiều."
- iron: place-level drops become fe2o3 5 (= first option); choice [ { id: red, label: Vỉa đỏ, drops: fe2o3 5, 900, 10 }, { id: black, label: Vỉa đen, drops: fe3o4 5, 900, 10 } ]
        ruleText "Chọn vỉa đỏ hoặc vỉa đen."; reason "Sắt có hai loại quặng: quặng đỏ và quặng đen."
- copper: choice [ { id: shallow, label: Hầm nông, drops: cuo 4, 900, 10 }, { id: deep, label: Hầm sâu, drops: cuo 10, 1800, 25 } ]
        ruleText "Chọn hầm nông hoặc hầm sâu."; reason "Càng vào sâu trong hầm, quặng càng nhiều."
- air: lab { labId: cold, drops: n2 2, o2 2, ar 2, ne 2 }; ruleText "Có Phòng lạnh: Ar và Ne gấp đôi."; reason "Không khí được làm lạnh để tách ra từng khí."
- well: lab { labId: pressure, drops: he 5 }; ruleText "Có Buồng áp suất: 5 He thay vì 3."; reason "Khí được nén lại để mang về nhiều hơn."
- gold: sender { match: { chemicalIds: [h2o] } }; ruleText "Gửi quái Nước (H₂O): +50%."; reason "Đãi vàng cần nước để rửa trôi cát."
- volcano: gate { match: { phase: solid } }; ruleText "Chỉ quái thể rắn được vào."; reason "Miệng núi lửa rất nóng. Chỉ quái thể rắn chịu được."
floorPrices: he 3 → 2, ar 2 → 1, ne 2 → 1
```

  The "never less than today" test treats iron by total (5 ≥ 5), as the spec says.
- [ ] **Step 4:** `packages/content/src/economy.ts`: `productionCosts` iterates `bestTrips(place)`; the "free" set takes the drops of every fee-0 trip; add the checks of Step 1 (starter and extractor ids come from the `extractorIds` argument plus the 6 starter ids exported by shared config: find the existing constant, do not duplicate the list). Add the issue codes to `validate.ts`.
- [ ] **Step 5:** `pnpm vitest run packages/content` and the content CLI validate (see `packages/content/package.json` scripts) → 0 issues. If another floor trips `FLOOR_ABOVE_COST`, lower it to the bound and list it in the commit body.
- [ ] **Step 6:** commit `feat(content): each mining place has its own rule; He, Ar, Ne floors follow the new costs`.

### Task 3: API: options, gate, labs at send time

**Files:**
- Create: `apps/api/prisma/migrations/20261204100000_expedition_option/migration.sql` (`ALTER TABLE "expeditions" ADD COLUMN "option_id" TEXT;`)
- Modify: `apps/api/prisma/schema.prisma` (`optionId String? @map("option_id")`), `apps/api/src/expeditions/service.ts`, `apps/api/src/expeditions/routes.ts`, `apps/api/test/helpers/fixtureEconomy.ts`
- Test: `apps/api/test/expeditions.test.ts`

**Interfaces:** Consumes Task 1. Produces: `POST /api/expeditions` accepts `optionId`; errors `400 UNKNOWN_OPTION`, `409 SENDER_NOT_ALLOWED`; every trip view carries `optionId`.

- [ ] **Step 1:** extend `fixtureEconomy`: iron becomes a choice place (`red` fe2o3×5 fee 10 900 s; `black` fe3o4×5 fee 12 600 s, different fee and duration on purpose), air becomes a lab place (`cold`: n2 2, o2 2, ar 2, ne 2), add a gated permit place `volcano` (`phase: solid`, drops s8×4, fee 30, permitPrice 100, bonusHabitat crystal) using fixture chemicals. Keep existing tests green by adjusting only the numbers they assert on iron.
- [ ] **Step 2: failing tests** (real DB, existing helpers):
  - send to iron with no `optionId` → 201, result fe2o3×5, `trip.optionId === 'red'`, fee 10 charged;
  - with `optionId: 'black'` → result fe3o4×5, 12 Xu charged, `readyAt - startedAt === 600 s × timeScale`;
  - `optionId: 'nope'` → 400 `UNKNOWN_OPTION`, coins and inventory unchanged; `optionId` on sand → 400 `UNKNOWN_OPTION`;
  - unknown option and no monster at once → `UNKNOWN_OPTION` (check order);
  - air without the cold lab → ar×1, ne×1; after buying `cold` → ar×2, ne×2; a trip started before the purchase still collects ar×1 (Review Focus 2);
  - volcano with a gas monster → 409 `SENDER_NOT_ALLOWED`, no fee, no monster removed, no slot used; with a solid monster → 201;
  - gate refused and slots full at once → `SENDER_NOT_ALLOWED` (check order);
  - `GET /api/expeditions` lists `rule`, `ruleText`, `reason` per place and `optionId` per trip; two trips to iron with different options list their own option (Review Focus 3);
  - collect twice still returns the same body.
- [ ] **Step 3:** run → fail. Run the migration on the test DB the way the test global setup already does (no manual step if it applies migrations itself; otherwise `pnpm db:migrate`), then `pnpm db:generate`.
- [ ] **Step 4:** implement. In `sendExpedition`: after the unlocked check call `placeOption`; after the ownership check read owned lab ids (only when `place.rule.kind === 'lab'`) and call `tripPlan`; use its `fee`, `durationS`, `drops`; store `optionId`. `toView` returns `optionId ?? null`. Routes map the two new outcomes.
- [ ] **Step 5:** `pnpm vitest run apps/api/test/expeditions.test.ts apps/api/test/permits.test.ts apps/api/test/quests.test.ts` → pass; `pnpm typecheck` clean.
- [ ] **Step 6:** commit `feat(api): expeditions take an option, respect the gate and read owned labs at send time`.

### Task 4: Web: the trip setup block in the dock panel

**Files:**
- Create: `apps/web/src/expeditions/TripSetup.tsx` (the reusable inner block: rule line, reason, options, lab hint, tray with preview and gate)
- Modify: `apps/web/src/expeditions/PlaceCard.tsx` (hosts `TripSetup`), `ExpeditionPanel.tsx` (passes `optionId` to the mutation, owned lab ids from `useLabs`), `TripList.tsx` (option label), `errors.ts`, `apps/web/src/api/queries.ts` (mutation variables)
- Test: `apps/web/test/expeditionPanel.test.tsx`

**Interfaces:**

```ts
export function TripSetup(props: {
  place: Place; owned: OwnedMonster[]; catalog: CatalogResponse | undefined;
  ownedLabIds: ReadonlySet<string>; labName(id: string): string; busy: boolean;
  onSend(chemicalId: string, optionId: string | undefined): void;
}): JSX.Element;
```

Lát B mounts this same component inside the island's mine card, so it must not assume the dock panel around it.

Copy (fixed): lab hint without the lab `Có {tên thiết bị} sẽ mang về nhiều hơn.`; with it `Đang dùng {tên thiết bị}.`; errors `UNKNOWN_OPTION` → `Không có phương án này.`, `SENDER_NOT_ALLOWED` → `Quái này không vào được nơi này.`; a gated monster's button is `disabled`, has `aria-disabled`, and shows the place's `ruleText` under its name; test ids `rule-{placeId}`, `option-{optionId}` (buttons with `aria-pressed`), `pick-{chemicalId}` (unchanged).

- [ ] **Step 1: failing tests** (existing test style with mocked queries): the rule line and reason render; a choice place shows 2 option buttons, the first pressed, clicking the second changes the drops shown on every monster button and the summary line (drops · time · fee); sending passes `{ placeId, chemicalId, optionId }`; a lab place shows the right hint for owned / not owned and the preview uses the lab drops when owned; a gated monster's button is disabled and clicking it sends nothing; a `sender` match shows `+50%`; a place with `rule.kind === 'none'` renders as before; the trip list shows `Mỏ sắt · Vỉa đen · {formula}` for a trip with `optionId: 'black'` and `Mỏ sắt · {formula}` when `optionId` is null.
- [ ] **Step 2:** run → fail. **Step 3:** implement; every preview number comes from `tripPlan`, none is computed in the component. **Step 4:** `pnpm vitest run apps/web/test/expeditionPanel.test.tsx apps/web/test/hud.test.tsx` and `pnpm typecheck` → pass.
- [ ] **Step 5:** commit `feat(web): the dock panel shows each place's rule, its options and who may go`.

### Task 5: Browser tests, docs, whole gate

**Files:**
- Modify: `e2e/loop.spec.ts` only if a number it asserts changed
- Create: `e2e/mining-rules.spec.ts`
- Modify: `docs/specs/2026-11-25-economy-expeditions-design.md` (one line under section 7 pointing to the new spec), `docs/art-requests.md` (Batch 2 is dropped: the mining trip is a 3D scene, see the new spec), `README.md` if it lists the expedition API

- [ ] **Step 1:** `e2e/mining-rules.spec.ts`, 2 tests on a fresh player, using the existing helpers and time scale: (1) Mỏ đồng, choose `Hầm sâu`, send, the trip row names `Hầm sâu`, collect, 10 CuO arrive and 25 Xu were charged; (2) buy the volcano permit, the gas monsters in the tray are disabled, send C, collect S₈.
- [ ] **Step 2:** whole gate, in this order: `pnpm test` (all vitest), `pnpm typecheck`, content validate, then `pnpm e2e` when ports 3111 and 5183 are free. Record counts.
- [ ] **Step 3:** commit `test(e2e): a choice trip and the volcano gate; docs point to the mining design`.
