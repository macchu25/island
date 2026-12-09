# Mining Island, the Seven Remaining Mines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every mine of the mining island is a real model in the game with its own outline, motion and rule state (spec 6.3), so the owner can judge the whole island.

**Architecture:** One data contract first, then seven recipes. A mine file's moving parts, state-dependent parts, glow points and vapour emitters are listed in the mining manifest (written by the Blender recipe, checked by the pack step); the web applies them generically, so a new mine needs no web code. Each mine is one Python module under `art/blender/mining/mines/`, discovered by name. Mỏ sắt and its file are not rebuilt.

**Tech Stack:** Blender 4.5 (`~/tools/blender-4.5.16-linux-x64/blender`, background, no render), `@gltf-transform` + meshoptimizer, React 19, react-three-fiber, vitest, Playwright.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md` sections 6.3, 6.4, 6.5, 6.6 step 4, 6.7, 6.10.

## Global Constraints

- Work only in the worktree `/home/huy/dev/chemimon/.worktrees/mining-mines` (branch `mining-mines`). Another session is live in `.worktrees/mining`: never run a command there, never write there.
- Not ours, never edited in this plan: `art/blender/mining/terrain.py`, `terrain_probe.py`, `apps/web/src/mining/Terrain.tsx`, `terrainMaterial.ts`, `layout.json`, the terrain and scatter parts of `pack.mjs`, `terrain.glb`, `scatter.glb`, anything under `art/blender/island_c/` or `apps/web/public/assets/island-c/`. A mine that needs a ground change gets a note in the ledger, not an edit.
- `iron.glb` and the `files.iron` manifest entry keep their bytes. The iron recipe in `build.py` keeps building the same file.
- Budget per mine file: at most 20,000 triangles, 500,000 bytes, 10 draw calls (ruling below). Whole island: at most 120 draw calls without monsters, at most 300,000 triangles drawn at the top quality level.
- Materials in a mine file: `slot:<one of the 10 existing slots>` with tints in vertex colours, `glow:lantern`, `glow:fire`, `water`. No new slot, no image in a file, no sparkle effect of any kind.
- A mine stays inside its site radius (at rest and at both ends of every motion). Nothing is taller than 0.1 inside a yard's standing area. Yards and radii come from `apps/web/src/mining/layout.json`; a recipe holds no yard number of its own.
- No ground disc: the terrain is the site's floor. A recipe may add small packed-earth or plank pads, never a full-site disc.
- Every mine names a crate point: flat (at most 0.1 high inside a 1.5 x 0.9 box), inside the site, outside the yards.
- Reduced motion: every mover stays at rest, vapour does not move.
- Desktop only. No phone layouts. Player-facing text is not added or changed.
- Heavy jobs run one at a time on this machine, across sessions. Before Blender, vitest or Playwright: `pgrep -af '[b]lender|[v]itest|[p]laywright test|[s]hot.mjs' | grep -v 'playwright/mcp'` must print nothing; wait and retry if it does (idle `@playwright/mcp` helpers are not heavy jobs).
- E2E for this branch uses a private database and its own ports (the controller supplies the config). Never `chemimon_test`, never ports 3111/5183/3131/5283.
- Commits use the repo-local identity (`macchu25 <macchu25@users.noreply.github.com>`). No push, no merge.

## Rulings made while planning

- Ruling: 10 draw calls per mine, was 6. Why: a named mover or state part is its own draw call, and spec 6.3 asks for motion and rule states on every mine. Cost if wrong: the island total (120) is the real limit and stays checked.
- Ruling: no new material slot. White sand, salt crust, basalt and sulphur are tints on `sandstone`, `plaster` and `rock`. Why: a new slot changes the home island's material library and its first load. Cost if wrong: flatter surfaces on those four; a later slice can add slots.
- Ruling: motion and state live in the manifest, not in node names. Why: the pack step folds a quantisation transform into mesh nodes, so node transforms cannot carry pivots; a list is also checkable. Iron's `cart`, `cart-a`, `cart-b` stay as a legacy form of one `slide` motion.
- Ruling: a mine that the spec draws against the ground (copper's cliff, the volcano's cone, the gold sluice on the river) builds that ground inside its own radius, as Mỏ sắt does. Why: the terrain files belong to the other session right now. Cost if wrong: a seam where the module meets the land; noted in the ledger as a terrain request.
- Ruling: vapour (cold at the tower, hot at the volcano) is one small code-defined billboard effect per mine, not geometry in the file.

## Review Focus

1. A manifest entry with a motion or state that names a node the file does not have: the mine must still draw, the bad entry is ignored, nothing throws.
2. A manifest from before this plan (no `motions`, `states`, `vapours`, `top`): parses as today; iron's cart still runs.
3. Rule states: the salt pans switch when a long trip starts and when it is collected; the frost and the tank row follow lab ownership after a purchase without a reload.
4. Reduced motion: no mover moves, no vapour moves, on every mine.
5. Ten scene swaps with all eight models: GPU geometry and texture counts do not grow.

---

### Task 1: The mine contract (manifest, pack, recipe loader, generic web)

**Files:**
- Modify: `art/blender/mining/build.py` (loader for mine modules; iron untouched), `art/blender/mining/pack.mjs` (mine part only), `apps/web/src/mining/manifest.ts`, `MineModels.tsx`, `motion.ts`, `state.ts`, `Sites.tsx`, `apps/web/src/island/E2EProbe.tsx`, `e2e/probe.ts`
- Create: `art/blender/mining/mines/__init__.py`, `art/blender/mining/mines/_demo.py` (test fixture mine, never shipped), `apps/web/src/mining/Vapour.tsx`
- Test: `apps/web/test/miningManifest.test.ts`, `miningMotion.test.ts`, `miningState.test.ts`, `mineModels.test.tsx`, `miningAssets.test.ts`, new `apps/web/test/miningVapour.test.tsx`

**Interfaces (produced):**

Manifest entry `files.<id>`, all new fields optional, positions in site space with three.js axes:

```ts
interface MineMotion { node: string; kind: 'slide' | 'loop' | 'spin' | 'sway'; a: [number, number, number]; b: [number, number, number]; period: number; phase?: number; angle?: number; shadow?: boolean }
interface MineState { node: string; when: string }
interface MineVapour { kind: 'cold' | 'hot'; x: number; y: number; z: number; r: number; h: number; when?: string }
interface MineFile { /* existing fields */ motions: MineMotion[]; states: MineState[]; vapours: MineVapour[]; top: number | null; glows: (GlowPoint & { when?: string })[] }
```

- `slide`: the node is built at `a`; offset `(b - a) * cartOffset(t, period)` with `t` shifted by `phase * period`. `shadow: true` draws the monsters' blob shadow under it.
- `loop`: offset `(b - a) * frac(t / period + phase)`. The node's content repeats every `b - a`, so the wrap is not seen.
- `spin`: rotation about the axis from `a` to `b`, angle `2π * frac(t / period + phase)`.
- `sway`: rotation about the same kind of axis, angle `angle * sin(2π * (t / period + phase))`; `angle` in radians, required for `sway`, at most 0.6.
- `period` in seconds, 0.5 to 120. `a` and `b` differ by more than 0.01.
- `when` grammar: `lab`, `trip`, `trip:<optionId>`, each with an optional leading `!`. Anything else makes the parser drop that entry.
- `top`: the file's highest point; the site's click volume and fog use it when present.

Web:
- `motion.ts`: `motionValue(kind, seconds, m): number` (pure; offset fraction for slide and loop, radians for spin and sway); `cartOffset` unchanged.
- `state.ts`: `mineFlags(place: Pick<Place, 'id' | 'rule'>, trips: readonly ExpeditionView[], ownedLabIds: ReadonlySet<string>): ReadonlySet<string>` gives `lab` when the place's rule is `lab` and that lab is owned; `trip` and `trip:<optionId>` for every trip of the place that is not collected. `whenMatches(when: string, flags: ReadonlySet<string>): boolean`.
- `MineModel` takes `flags: ReadonlySet<string>`. Every mover gets a parent group of its own (pivot group at `a` for spin and sway), casts no shadow. A state node is visible only while its `when` matches; glow points and vapours with `when` likewise. A flag change asks for one shadow-map update. An entry whose node is missing is skipped.
- A file with nodes `cart`, `cart-a`, `cart-b` and no `motions` entry for `cart` behaves as `{ node: 'cart', kind: 'slide', period: 9, shadow: true }` with `a`, `b` from the two empty nodes (today's behaviour, same tests).
- `Vapour.tsx`: `<Vapour points={MineVapour[]} still={boolean} />`, one instanced mesh of camera-facing soft puffs (6 per point), alpha-blended, no depth write, animated in the vertex shader from one time uniform. `cold` falls `h` and is pale blue-white; `hot` rises `h` and is warm grey. No frame-by-frame JS per puff.
- Probe (only with `e2e=1`): `forceMineFlags(id: string, flags: string[] | null): void` overrides a site's flags until cleared; `mineFlags(id): string[]`.

Blender:
- `build.py -- --mine <id> --out DIR`: `iron` as today. Any other id loads `mines/<id>.py` and calls its `build(site, api)`; the module registers parts through `api`: `api.static(parts)`, `api.mover(name, parts, kind, a, b, period, phase=0, angle=None, shadow=False)`, `api.state(name, parts, when)`, `api.glow(kind, x, y, z, when=None)`, `api.vapour(kind, x, y, z, r, h, when=None)`, `api.crates(x, z)`, `api.tint(key, slot, rgb)`. Points given to `api` are in three.js site axes. One joined mesh per static, per mover and per state name. The same checks as iron (radius incl. both motion ends, yards, crate point, triangles, draw calls) run for every mine, and the sidecar carries `motions`, `states`, `vapours`, `top`.
- `mines/_demo.py`: a 200-triangle mine with one mover of each kind, two state parts and one vapour, used only by the tests (built into a temp directory, never into `public`).

Pack (mine part): accepts `water`; draw-call budget 10; copies and checks `motions`, `states`, `vapours`, `top` (node exists as its own node in the file, kind and grammar valid, numbers finite); refuses ids starting with `_` when the target is the public assets directory.

- [ ] **Step 1: Failing unit tests.**
  - `miningManifest.test.ts`: the shipped manifest still parses and `files.iron` gets `motions: []`, `states: []`, `vapours: []`; an entry with one valid and one invalid motion keeps the valid one; `when: 'trip:long'`, `'!lab'`, `'trip'` are kept, `'lab:x'`, `''`, `'!!lab'` are dropped; a `sway` without `angle` is dropped; `period: 0` is dropped.
  - `miningMotion.test.ts`: `slide` is 0 at t 0, 1 at half a period, continuous; `loop` rises 0 to 1 and wraps; `spin` reaches 2π at one period; `sway` stays within ±angle and is 0 at t 0; `phase` shifts each.
  - `miningState.test.ts`: `mineFlags` for a lab place with and without the lab; for a choice place with one uncollected trip of option `long` gives `trip` and `trip:long`; a collected trip gives nothing; `whenMatches` with and without `!`.
  - `mineModels.test.tsx` (mocked GLTF with nodes `m`, `rotor`, `dry`, `wet`): the rotor's parent group rotates after frames and not under reduced motion; `dry` is visible only with flag `trip:long`, `wet` only without; a motion naming a missing node does not throw and the model still mounts; no mover mesh has `castShadow`; iron's legacy cart test passes unchanged; a glow with `when: 'trip:deep'` is drawn only with that flag.
  - `miningVapour.test.tsx`: 2 points give one instanced mesh with 12 instances; `still` sets the time uniform once and never again.
  - `miningAssets.test.ts`: per-file budget is 10 draw calls; for every file, every `motions[].node` and `states[].node` is a node of the GLB; the sum of `drawCalls` over files plus terrain plus scatter kinds is at most 120; material names match `/^(slot:[a-z-]+|glow:(lantern|fire)|water)$/`.
- [ ] **Step 2: Run them** (`pnpm --filter @chemimon/web exec vitest run test/mining* test/mineModels*`). Expected: the new cases fail.
- [ ] **Step 3: Implement** the web side, then the recipe loader and the pack checks.
- [ ] **Step 4: Prove the Blender and pack path** on `_demo` into a temp directory: `blender -b --python art/blender/mining/build.py -- --mine _demo --out /tmp/…/demo && node art/blender/mining/pack.mjs /tmp/…/demo`. Expected: `MINE_OK _demo`, a manifest with 4 motions, 2 states, 1 vapour, `top`. Add a unit test that reads a committed copy of that small manifest (`apps/web/test/fixtures/mine-demo-manifest.json`) through the parser.
- [ ] **Step 5: Rebuild iron and compare:** build `iron` into a temp directory, pack it there, and check the packed file is byte-identical to the committed `iron.glb`. Expected: identical. If Blender output is not stable, compare triangles, draw calls, node names and the manifest entry instead, and say so in the report.
- [ ] **Step 6: Web suite and type check.** `pnpm --filter @chemimon/web exec vitest run && pnpm typecheck`. Expected: all pass.
- [ ] **Step 7: Commit** `feat(mining): mine files carry their motions, states and vapours; the game applies them`.

### Tasks 2 to 8: one mine each

Every mine task has the same files and steps; only the brief differs.

**Files:**
- Create: `art/blender/mining/mines/<id>.py`
- Create (generated, committed): `apps/web/public/assets/mining/<id>.glb`; `manifest.json` gains `files.<id>`
- Test: `apps/web/test/miningAssets.test.ts` (one `describe` per mine with the assertions of its brief)

**Steps (each mine):**
- [ ] Write the failing assertions of the brief in `miningAssets.test.ts`; run; expected FAIL (no entry).
- [ ] Write the recipe. Read `build.py` (iron) first for the pattern and the helpers (`C.box`, `C.cyl`, `C.mesh`, `C.sweep`, `C.lumpy`, `heap`, `chunk`, `ladder`, `tool`, `paint`).
- [ ] Build and pack: `~/tools/blender-4.5.16-linux-x64/blender -b --python art/blender/mining/build.py -- --mine <id> --out apps/web/public/assets/mining && pnpm mining:pack`. Expected: `MINE_OK <id>`. Check `git status` shows no change to `iron.glb`, `terrain.glb`, `scatter.glb`, and that `manifest.json` changed only by gaining `files.<id>`.
- [ ] Look at it in the game with the controller's shot script (`node ~/.cache/chemimon-mines-shots/shot.mjs <id> <outdir>`; it writes a close view, a closer view, the whole island, and one picture per state flag). Read the pictures. Iterate until the brief's look list is met. At least two rounds.
- [ ] Run the mining unit tests and the type check. Commit `feat(mining): <name> is a real model`.

**Look bar for every mine (the owner's words so far: "tự nhiên", "nét và chi tiết", compared against the home island):**
- The outline named in the brief is readable from the whole-island view, and differs from the other seven.
- Rock and earth are lumpy, never smooth primitives; built things have visible construction (posts, planks, braces, bands, rivets as small boxes).
- At least 12 small props around the works, placed off-grid with varied yaw: crates, sacks, tools, buckets, coils, planks, spill heaps of the mine's own material.
- Colours are tints of the material slots, varied by vertex colour (no flat single-colour surface larger than 1.5 units).
- The mine sits in the land: a ragged, low skirt of its own material at the edges, no straight edge against the terrain, no disc.
- Lanterns on timber posts (glow `lantern`) at the works, as on Mỏ sắt.

**Task 2: Hồ muối (`salt`), choice, r 4.5, yards `short` (left) and `long` (right).**
- Outline: a flat grid. Behind the yards, two blocks of square evaporation pans (3 x 2 each, low clay rims 0.12 high, plank walkways between), one block behind each yard. Left block (short) always holds brine (`water`). Right block (long): state part `long-wet` (brine, `when: '!trip:long'`) and state part `long-dry` (white crust with low salt ridges, `when: 'trip:long'`).
- Cone-shaped salt piles (white, pale pink tint low down) of three sizes at the back and between the blocks; a rake and a barrow beside one.
- A small timber wind pump at the back centre, 2.6 high, 4 canvas blades: mover `rotor`, `spin`, period 7.
- A sluice gate and a short timber channel from the back edge to the pans.
- Palette: white and pale pink (`plaster` tints), clay rims (`sandstone`), timber.
- Crate point near (0, 3.9).
- Test: entry exists; motions has `rotor` spin; states has `long-wet` with `!trip:long` and `long-dry` with `trip:long`; at least 2 lantern glows; file uses `water`.

**Task 3: Bãi cát (`sand`), none, r 4.5, yard `main`.**
- Outline: low and wide. Two or three low dunes (lumpy, at most 0.9 high) at the back and sides with wind ripples (thin raised ridges), pale cream sand.
- A timber scraper frame with a toothed drag bucket on a rope at the left; a conveyor at the right: a sloped timber frame 3.2 long rising to 1.4, a dark belt, and mover `belt-load`, `loop`, period 2.4: a row of small sand lumps spaced one repeat apart, both ends hidden under a hopper and a chute hood.
- Under the conveyor's high end, a tall cone of white sand (1.3 high), the brightest thing on the site; sieves, shovels, sacks.
- Palette: cream and white (`sandstone`, `plaster` tints), timber, a little brass on the winch.
- Crate point at the left front, outside the yard.
- Test: entry exists; motions has `belt-load` loop with `|b - a|` under 1; no states; `top` under 2.2.

**Task 4: Mỏ đồng (`copper`), choice, r 4.5, yards `shallow` (left) and `deep` (right).**
- Outline: a dark rock bluff across the back (lumpy, 3.2 to 3.8 high, uneven top, falling to the sides), with two timber-framed tunnel mouths: the left one low at ground level (shallow), the right one higher, reached by a plank ramp on trestles (deep). The mouths are dark recesses, at least 0.8 deep.
- Green veins: bands of verdigris green vertex colour running diagonally over the rock, thicker around the mouths; green-tinted ore heaps by each yard.
- Mover `lamp-shallow` and mover `lamp-deep`: a lantern hanging on a chain inside each mouth, `sway`, angle 0.22, periods 3.1 and 3.7. Glow `lantern` at each lamp; the deep one and two more points inside the deep tunnel carry `when: 'trip:deep'`. The shallow lamp glow carries `when: 'trip:shallow'`. Two always-on post lanterns at the yards.
- Props: an ore sled, timber props stacked, picks, a ladder against the bluff.
- Palette: dark rock (`rock` tinted cool dark), verdigris, timber, brass.
- Note for the ledger: ask the terrain owner for `rise` behind copper.
- Test: two sway motions; glows include at least 3 with `trip:deep` and 1 with `trip:shallow`; `top` over 3.

**Task 5: Sông đãi vàng (`gold`), sender, r 4, yard `main`.**
- Outline: a stepped line of water. A timber flume on trestles comes in from the right edge (the river side) at 1.5 high, drops through three sluice boxes that step down across the back of the site, and ends in a small rock-rimmed settling pool at the left. Water (`water`) lies in the flume, the boxes and the pool.
- Mover `ripples`, `loop`, period 1.6: thin pale strips on the water of the boxes, repeat spacing 0.5, ends hidden under the box lips.
- Riffle bars across each box; ochre gravel heaps; a rocker box, gold pans (brass discs), buckets, a pick; ochre and grey river stones around the pool; reeds are scatter's job, not ours.
- Palette: timber, ochre earth (`sandstone` tint), river blue, small brass.
- Note for the ledger: ask the terrain owner for a side channel from the river to the flume's foot.
- Test: `ripples` loop; file uses `water`; no states.

**Task 6: Tháp tách khí (`air`), lab `cold`, r 4, yard `main`.**
- Outline: the tallest built thing on the island: a brass column 6.4 high on a stone plinth, banded, with a domed cap and a finial; a white insulated second column 4.2 high beside it; a helical pipe wound around the tall column (a swept tube, 5 turns); a platform with a rail at two thirds height and a ladder.
- State part `frost` (`when: 'lab'`): white frost sleeves over the helical pipe and icicle spikes under the platform. State part `plain` is not needed: the frost covers.
- Vapour: `cold` at the pipe's foot and under the platform, always on, `r` 0.5, `h` 1.6; two more with `when: 'lab'`.
- Three gas cylinders in a rack, a valve wheel: mover `wheel`, `spin`, period 12; a gauge; coiled hose; lanterns.
- Palette: brass, white (`plaster`), stone plinth (`stone-slabs`).
- Test: `top` over 6; `frost` with `lab`; at least 2 vapours of kind `cold`, at least one with `when: 'lab'`.

**Task 7: Giếng khí tự nhiên (`well`), lab `pressure`, r 4, yard `main`.**
- Outline: low works under bright balloons. A squat steel-blue wellhead (a cast collar, a stack of flanges, two valve wheels, a pressure gauge) on a stone curb, 1.3 high; a pipe run on low supports to a filling stand.
- Three balloons on long strings tied to the filling stand, tops between 3.2 and 4.4: movers `balloon-a`, `balloon-b`, `balloon-c`, `sway`, angles 0.10 to 0.14, periods 4.3, 5.1, 3.7, pivots at the tie point. Each balloon and its string are one node. Colours: three different muted tints.
- State part `tanks` (`when: 'lab'`): a rack of five compressed-gas bottles with a manifold pipe, at the left.
- Props: a hand cart with two bottles, spare valve, wrench, coiled rope, a windsock on a pole is allowed.
- Palette: steel blue (`slate-roof` or `brass` tinted blue-grey), stone curb, timber.
- Test: three sway motions with different periods; `tanks` with `lab`; `top` over 3.

**Task 8: Miệng núi lửa (`volcano`), gate, r 6, yard `main` at z 3.3.**
- Outline: a cone. Centre about (0, -1.6), base radius about 4.1, 7.5 high, truncated, with a crater 1.2 across and 0.8 deep; lumpy dark basalt with gullies running down; the base breaks into scree toward the yard.
- A ragged ring of sulphur yellow around the crater lip and streaking down two gullies; yellow crust patches and small sulphur heaps at the foot; a glowing orange crater floor (`glow:fire` surface) and 3 `fire` glow points inside the crater, 2 small ones in cracks low on the cone.
- Vapour: `hot` at the crater (`r` 0.9, `h` 2.6) and at two fumaroles on the flank, always on.
- At the foot, works for solid monsters: a stone-lined sulphur pit, baskets, a timber sled, iron tongs, a warning post with lanterns.
- Palette: basalt (`rock` tinted dark), sulphur yellow (`sandstone` or `plaster` tint), orange glow.
- Budget watch: the cone is the largest mesh; keep it under 9,000 triangles.
- Note for the ledger: ask the terrain owner to lift the land behind the volcano.
- Test: `top` over 7; at least 3 `fire` glows; at least 2 `hot` vapours; no motions required.

### Task 9: The whole island

**Files:**
- Modify: `apps/web/src/mining/standins.ts` only if a test needs the tops; `e2e/mining-island.spec.ts`
- Test: `apps/web/test/miningAssets.test.ts`, `e2e/mining-island.spec.ts`

- [ ] `miningAssets.test.ts`: all 8 site ids have a file; the island draw-call sum is at most 120; the file bytes sum plus terrain plus scatter is under 8 MB.
- [ ] `e2e/mining-island.spec.ts`: after sailing, all 8 `model-<id>` nodes exist and no `shape-` node; the salt pans switch (`long-dry` visible) while a long trip is uncollected and switch back after Nhận; with `forceMineFlags('air', ['lab'])` the frost node is visible; reduced motion keeps the rotor still; ten swaps keep GPU memory level; the manifest abort test still shows 8 stand-ins.
- [ ] Measure triangles drawn at quality 4 with the probe or the stats readout; record in the spec note 6.10. Expected: at most 300,000.
- [ ] Rebase onto the tip of `mining-detail` if it moved; rebuild nothing of theirs; re-run `pnpm mining:pack` only if `manifest.json` conflicts (take theirs for `terrain` and `scatter`, ours for `files`).
- [ ] Whole gate, one job at a time: web and API unit tests, type check, content validate, full e2e on the private database.
- [ ] Shots of every mine and of the whole island for the owner. Final whole-branch review by a fresh reviewer, one fix pass.
- [ ] Stop for the owner. No merge, no push.
