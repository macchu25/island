# Mining Island, Sample Mine (Mỏ sắt in the game) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỏ sắt is a real model in the game, on the mining island behind `?mining=1`, so the owner can approve the look in the game before the other 7 mines are built.

**Architecture:** A new Blender recipe directory builds one mine module at a time in site space, reusing the home island's helper functions without editing or running the home recipe. A pack step compresses the file and writes a mining manifest. On the web, a mine listed in the manifest replaces its stand-in shape; every other mine stays a stand-in. The material library is shared between the two scenes.

**Tech Stack:** Blender 4.5 (`~/tools/blender-4.5.16-linux-x64/blender`, background mode, no render), `@gltf-transform` + meshoptimizer (already used by `art/blender/island_c/pack.mjs`), React 19, react-three-fiber, drei `useGLTF`, vitest, Playwright.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md` section 6 (6.3 row "Mỏ sắt", 6.4, 6.5, 6.6 step 2, 6.7).

## Global Constraints

- Home island outputs do not change: no edit under `art/blender/island_c/` and no changed byte under `apps/web/public/assets/island-c/`. Only `export` keywords may be added to `apps/web/src/island/c/Modules.tsx` and `manifest.ts`, plus the library hand-over of Task 3.
- Budget per mine module (spec 6.5): ≤ 20,000 triangles, ≤ 500 KB, ≤ 6 draw calls.
- Materials: only the 10 existing slots, with tints in vertex colours. Red and black rock both use slot `rock`. Glow kinds: `lantern` and `fire` only. No sparkle effect of any kind.
- Work yard (spec 6.3): nothing taller than 0.1 inside the area where the two monsters of a yard stand. Yards come from `apps/web/src/mining/layout.json`; the recipe reads that file, it holds no yard number of its own.
- The home island must not request any file under `/assets/mining/`.
- Desktop only. No phone layouts.
- Heavy jobs run one at a time: never Blender while a Playwright or vitest run is active. API vitest and e2e share the database `chemimon_test`: never two at once. E2E ports: `E2E_API_PORT=3131 E2E_WEB_PORT=5283`.
- With the switch off, players see no change.
- The step ends at the owner's look approval. Real terrain, the pier and the other 7 mines are not in this plan.

## Rulings made while planning

- The mine stands on the flat stand-in ground at y 0 in this plan. The spec's "on a slice of height-map ground" is replaced by Task 4, which measures a height-map ground without shipping it. Reason: the look approval does not depend on the ground, and a ground generator is the larger unknown. Cost if wrong: slope problems (camera, shadows, signs) show up one step later.
- The pit is built above ground as a terraced cut into a horseshoe hill, because the ground is flat at y 0 and a hole below it would be covered by the ground disc.
- No Blender render. The self-check is a screenshot of the game. Reason: memory (an earlier render was killed), and the owner approves in the game anyway.
- Helpers of `art/blender/island_c/build.py` are reused by executing its source without its last line (`main()`), in a private module object. Cost if wrong: a change to the home recipe's last line breaks the mining recipe; the loader asserts that line and fails loudly.

## Review Focus

1. The manifest is missing, broken, or lists a file that fails to load: every mine must still show its stand-in and the loop must stay playable.
2. A mine model loads while a trip is running there: monsters, crates, fog, sign and click target must be unchanged.
3. Reduced motion: the cart does not move.
4. Ten scene swaps: GPU geometry and texture counts do not grow.
5. A page reload on the mining island (no home island mounted before): the model still gets its textures.

---

### Task 1: Blender recipe, pack step and manifest for Mỏ sắt

**Files:**
- Create: `art/blender/mining/build.py`, `art/blender/mining/pack.mjs`
- Create (generated, committed): `apps/web/public/assets/mining/iron.glb`, `apps/web/public/assets/mining/manifest.json`
- Modify: `package.json` (script `mining:pack`)
- Test: `apps/web/test/miningAssets.test.ts`

**Interfaces:**
- Produces: `manifest.json` = `{ "version": 1, "files": { "<placeId>": { "file": "<placeId>.glb", "tris", "bytes", "drawCalls", "glows": [{kind,x,y,z}], "yardTop": number } } }`. Glow points and all positions are in site space, three.js axes (x right, y up, z toward the camera).
- Produces: `iron.glb` nodes: `iron` (joined static mesh), `cart` (mesh), `cart-a` and `cart-b` (empty nodes: the two ends of the cart's run; the cart is built at `cart-a`). Material names: `slot:<slot>` or `glow:<kind>`.

Shape (site radius 5, yards from layout: red at x -2.4, black at x +2.4, both at z 2.5, two monsters 2.1 apart in each):
- Horseshoe hill open toward +z, 3 terraces, each 0.7 high and about 0.9 deep, top at about 2.1 to 2.4. Left half (x < 0) rust red, right half black; the split is a hard line at x 0 so the two seams read from the whole-island view. Lumpy rock, not smooth.
- Each terrace face on each side has darker ore bands of its own colour.
- One ore heap beside each yard in that seam's colour, outside the standing area.
- Rail track on the centre line from z -2.6 to z 1.3 with timber sleepers; a timber buffer at each end. It stops behind the yards (the yards' standing rectangles start at z 1.6 and leave a corridor only 0.9 wide). The cart (dark iron body, timber frame, a heap of mixed ore) runs between `cart-a` (z -2.0) and `cart-b` (z 0.9).
- A timber post with a lantern at each yard's outer back corner, inside the site radius (glow kind `lantern`, 2 points, both with z > 0).
- Yards: flat packed earth pads whose top is the floor height monsters already stand on in the mining scene. The pale stand-in floor disc of a site is not drawn once its model is loaded (it would z-fight the pads).
- Only the primitive builders of the home recipe are used (box, cylinder, mesh, sweep, lumpy). Its composite builders (lantern, boulder, crate, barrel) read the home ground, paths and plots; glow points are written by the mining recipe itself.

- [ ] **Step 1: Write the failing test** `apps/web/test/miningAssets.test.ts` (reads files from `apps/web/public/assets/mining/` with node fs):
  - `manifest.json` parses, `version === 1`, has `files.iron`.
  - every key of `files` is a site of `MINING_LAYOUT`; every `file` exists; its size equals `bytes`.
  - `tris ≤ 20000`, `bytes ≤ 500000`, `drawCalls ≤ 6`, `yardTop ≤ 0.1`.
  - every glow kind is `lantern` or `fire`; iron has exactly 2 glows, one with x < 0 and one with x > 0.
  - the GLB JSON chunk of `iron.glb`: node names include `iron`, `cart`, `cart-a`, `cart-b`; every material name matches `/^(slot:(rock|timber|brass|sandstone)|glow:(lantern|fire))$/`; no images; `extensionsUsed` includes `EXT_meshopt_compression`.
  - `cart-a` and `cart-b` differ only in z; `cart-b` z is greater than `cart-a` z by more than 2.5 (the cart runs toward the camera: this catches a flipped axis).
  - both glow points have z > 0.

- [ ] **Step 2: Run it.** `pnpm --filter @chemimon/web exec vitest run test/miningAssets.test.ts`. Expected: FAIL, manifest file missing.

- [ ] **Step 3: Write `art/blender/mining/build.py`.** Usage: `blender -b --python art/blender/mining/build.py -- --mine iron --out DIR`. It loads the home recipe as described in the rulings (assert its source ends with `main()`), adds tinted materials on slot `rock` (`ore_red`, `ore_red_dark`, `ore_black`, `ore_black_dark`, `earth_pad`), builds the mine at the origin in site space, applies transforms and box UVs with the home helpers, remaps to output materials, joins the static parts into `iron`, keeps `cart` separate, adds the two empties, exports with the home export helper, reads the file back with the home check helper, and fails on: triangles > 20,000, draw calls > 6, any vertex farther than the site radius from the origin, anything above 0.1 inside either yard rectangle (stand points ± 0.9 in x and z). Writes `DIR/sidecar.json` = `{ "iron": { "glows": [...], "yardTop": n } }`.

- [ ] **Step 4: Write `art/blender/mining/pack.mjs`.** Usage: `node art/blender/mining/pack.mjs [DIR]` (default `apps/web/public/assets/mining`). For every `<id>.glb` named in `sidecar.json`: refuse an already compressed file, measure, meshopt-compress (level `high`), read back and compare triangles and draw calls, check the budget, then write `manifest.json` and delete `sidecar.json`. Add `"mining:pack": "node art/blender/mining/pack.mjs apps/web/public/assets/mining"` to `package.json`.

- [ ] **Step 5: Build and pack** (no other heavy job running):
  `~/tools/blender-4.5.16-linux-x64/blender -b --python art/blender/mining/build.py -- --mine iron --out apps/web/public/assets/mining && pnpm mining:pack`
  Expected: prints `MINE_OK iron` with the triangle and draw-call numbers, then the pack line with bytes.

- [ ] **Step 6: Run the test.** Expected: PASS.

- [ ] **Step 7: Check the home files once:** `git status --porcelain -- apps/web/public/assets/island-c art/blender/island_c` prints nothing. Commit `feat(mining): Blender recipe and packed model for Mỏ sắt`.

### Task 2: The game shows a mine model in place of its stand-in

**Files:**
- Create: `apps/web/src/mining/manifest.ts`, `apps/web/src/mining/MineModels.tsx`, `apps/web/src/mining/motion.ts`
- Modify: `apps/web/src/mining/Sites.tsx`, `apps/web/src/mining/MiningScene.tsx`, `apps/web/src/island/c/Modules.tsx` (export `prepare` and `Looks`), `apps/web/src/island/c/manifest.ts` (export `parseFile`), `apps/web/src/island/E2EProbe.tsx` or the probe's file (add `memory()`), `e2e/probe.ts`
- Test: `apps/web/test/miningManifest.test.ts`, `apps/web/test/mineModels.test.tsx`, `apps/web/test/miningMotion.test.ts`, `e2e/mining-island.spec.ts`

**Interfaces:**
- Consumes: Task 1's manifest and GLB contract.
- Produces:
  - `MINING_DIR = '/assets/mining'`; `interface MineFile extends IslandCFile { yardTop: number }`; `parseMiningManifest(body: unknown): { version: 1; files: Record<string, MineFile> } | null` (null unless version 1 and `files` is an object; broken entries dropped; an entry whose key is not a layout site is dropped); `useMiningManifest(): { files: Record<string, MineFile> }` (query key `['mining-manifest']`, `staleTime: Infinity`, `retry: false`; any failure gives `{ files: {} }`).
  - `cartOffset(seconds: number, period = CART_PERIOD_S): number` in 0..1, eased back and forth, `CART_PERIOD_S = 9`; 0 at second 0.
  - `<MineModelsProvider>` (owns the material library and looks for the mining scene, one texture step per frame) and `<MineModel id file fallback />`: shows `fallback` until the file is ready, on a load error and after `LOAD_TIMEOUT_MS`; when ready renders a group named `model-<id>`. For a file with nodes `cart`, `cart-a`, `cart-b` it moves the cart by `(b - a) * cartOffset(t)`, applied to a parent group it creates around `cart` (never by writing the node's own position: the pack step folds a quantisation transform into mesh nodes). Under reduced motion the cart stays at `cart-a`. The cart casts no shadow into the scene's shadow map (that map is refreshed only on state changes, so a moving caster would leave its shadow behind); it gets the blob shadow the monsters use, moving with it.
  - Probe: `memory(): { geometries: number; textures: number }` from the renderer's info.

- [ ] **Step 1: Failing unit tests.**
  - `miningManifest.test.ts`: the shipped manifest parses and keeps `iron` with `yardTop`; `version: 2` gives null; an entry with a bad file name is dropped; a key that is not a layout site is dropped; a non-object body gives null.
  - `miningMotion.test.ts`: `cartOffset(0) === 0`; `cartOffset(CART_PERIOD_S / 2)` is 1 within 1e-6; `cartOffset(CART_PERIOD_S)` is 0 within 1e-6; every sample in a period is within 0..1; the function is continuous (two samples 1 ms apart differ by less than 0.01).
  - `mineModels.test.tsx` (drei `useGLTF` mocked the way the island C tests mock it; the manifest set in the query cache): without a manifest all 8 `shape-<id>` exist and no `model-` node; with `iron` in the manifest `model-iron` exists, `shape-iron` does not, the other 7 shapes do; when the file load throws, `shape-iron` is back; with a running trip at iron the monster node, `hit-site-iron`, `sign-site-iron` and (when ready) `crates-iron` are still there; under reduced motion the cart group's position stays 0 after advancing frames; no mesh under the cart has `castShadow`; `floor-iron` is absent once the model is loaded and present while the stand-in shows.
- [ ] **Step 2: Run them.** Expected: FAIL (modules missing).
- [ ] **Step 3: Implement** the three new files and the wiring in `Sites.tsx` (the stand-in mesh becomes the `fallback`) and `MiningScene.tsx` (provider around the sites; glow points of loaded mines drawn with the home `Glow` component, offset by the site position). The scene's start view uses the manifest-independent tops it already has.
- [ ] **Step 4: Run the web suite and type check.** `pnpm --filter @chemimon/web exec vitest run && pnpm typecheck`. Expected: all pass, no error.
- [ ] **Step 5: Browser tests** in `e2e/mining-island.spec.ts`:
  - after sailing, `model-iron` is in the scene and `shape-iron` is not; `shape-sand` is.
  - a request for `/assets/mining/manifest.json` is made only after sailing (the existing "home never asks" test now has a real file to catch).
  - "ten swaps keep GPU memory level": sail out and home 5 times (skip the transition with a click), read `memory()` after the 2nd and the 10th swap on the same island; geometries and textures are equal.
  - with the manifest request aborted (`page.route` → abort), the island shows 8 stand-ins and the copper loop of the first test still works to the point the card opens.
- [ ] **Step 6: Run** `E2E_API_PORT=3131 E2E_WEB_PORT=5283 pnpm exec playwright test -c e2e/playwright.config.ts mining-island`. Expected: all pass.
- [ ] **Step 7: Commit** `feat(mining): a mine listed in the manifest replaces its stand-in; Mỏ sắt's cart runs`.

### Task 3: One material library for both scenes

**Files:**
- Create: `apps/web/src/island/c/sharedLibrary.ts`
- Modify: `apps/web/src/island/c/Modules.tsx` (the loader takes its library from the holder), `apps/web/src/mining/MineModels.tsx`, `apps/web/src/island/c/materials.ts` (a read-only `hasSet` flag if none exists)
- Test: `apps/web/test/sharedLibrary.test.ts`, additions to `apps/web/test/mineModels.test.tsx`

**Interfaces:**
- Produces: `LIBRARY_LINGER_MS = 10_000`; `acquireLibrary(create?: () => MaterialLibrary): MaterialLibrary`; `releaseLibrary(): void`. The holder counts users. At zero users it waits `LIBRARY_LINGER_MS`, then disposes; an acquire inside the wait cancels it and returns the same library.
- The mining provider calls `setTier('high', { normalMaps: true })` only when the library has no texture set yet (a reload on the mining island); otherwise it leaves the home island's set in place.

- [ ] **Step 1: Failing tests** (`sharedLibrary.test.ts`, fake timers, a stub library with a `dispose` spy): two acquires return the same object; release then acquire inside 10 s returns the same object and never disposes; release and 10 s pass → disposed once, the next acquire creates a new one; two users, one release → not disposed. In `mineModels.test.tsx`: a library that already has a set is not given another tier by the mining provider; one without a set gets `high` with normal maps.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement.** In `Modules.tsx` only the creation and disposal of the library change (acquire in the effect, release in its cleanup); `Looks` stays per scene.
- [ ] **Step 4: Run** the web suite and type check. Expected: all pass; the island C tests pass unedited.
- [ ] **Step 5: Browser check.** The ten-swap test and the reload test of `mining-island.spec.ts` must open island C as the home island (not the classic one), or they never touch the shared library: add that variant. Run `island-c` and `mining-island` specs. Expected: all pass. An island C unit test that expects disposal on unmount is updated to expect disposal after the linger time, and that edit is named in the ledger.
- [ ] **Step 6: Commit** `feat(island): the material library is kept across the trip between the islands`.

### Task 4: Measure a height-map ground (no shipped file)

**Files:**
- Create: `art/blender/mining/terrain_probe.py`
- Modify: `docs/specs/2026-12-04-mining-island-design.md` (one dated note under 6.5 with the measured numbers)

- [ ] **Step 1: Write the script.** It builds a height field for the whole mining island from `apps/web/src/mining/layout.json` (island ellipse, each site flattened to its y inside its radius with a 1.5 wide blend, hills between sites from seeded noise, shore falling to the water line), at grid steps 1.0, 0.75 and 0.5, joined and decimated the way the home ground is. It prints, per step: triangles, raw GLB bytes of an export to a temp directory, and the largest height error against the 0.25 grid. It writes nothing under `apps/web/public`.
- [ ] **Step 2: Run** `~/tools/blender-4.5.16-linux-x64/blender -b --python art/blender/mining/terrain_probe.py`. Expected: three lines `TERRAIN step=… tris=… bytes=… err=…`.
- [ ] **Step 3: Record** the numbers and the step that fits the 40,000-triangle and 1.5 MB budget (or the statement that none does) in the spec note. Commit `docs(mining): measured height-map ground against the budget`.

### After the tasks

- Order: Task 1 ends at a contract-valid file; after Task 2 the look is iterated with game screenshots and posted for the owner's approval. Tasks 3 and 4 do not gate that.
- Whole gate (unit, type check, content validate, full e2e), one job at a time.
- Screenshots of Mỏ sắt in the game: whole-island view, close view, each seam with a monster, with crates, at reduced motion. Compare against spec 6.3.
- Final whole-branch review by a fresh reviewer, one fix pass.
- Stop for the owner's look approval.
