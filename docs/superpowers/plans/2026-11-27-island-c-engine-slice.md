# Island C, plan 1: engine slice and performance rehearsal

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show the sample corner of island C inside the real game behind a URL switch, in the module format of the design, and produce phone-readable performance numbers for a whole-island load.

**Architecture:** The spike Blender script gains a module export that writes origin-centred place files, a base file, an instanced scatter file, slot-named materials with no images, and separate texture files. The game gets a second island variant (`?island=c`) with its own lighting, a material library that maps slot names to shared textured materials, two quality tiers, ordered loading, cheap glow sprites and decals, and a rehearsal mode that repeats the corner over all 13 plots with an on-screen stats readout.

**Tech Stack:** Blender 4.5.16 headless (`~/tools/blender-4.5.16-linux-x64/blender`), glTF 2.0 with `EXT_mesh_gpu_instancing`, `@gltf-transform` (meshopt), React 19, react-three-fiber 9, drei 10, three 0.187, TanStack Query 5, vitest 3 with `@react-three/test-renderer`, Playwright.

**Spec:** `docs/specs/2026-11-27-island-c-design.md` (sections 4, 6.1 to 6.5, 7 steps 1 and 2). This plan covers steps 1 and 2 only. Base, the other 11 places, the texture swap and the default flip are later plans.

## Global Constraints

- Worktree `/home/huy/dev/chemimon/.worktrees/island-c`, branch `island-c`. No push, no merge.
- With no `island=c` in the URL the game is byte-for-byte the classic island: no new file is fetched, no light, tone mapping or material changes.
- `apps/web/src/island/layout.json` is not edited. Habitat floor top y = 0.025. Inside 0.8 × r of a habitat nothing is taller than 0.1.
- Scene names stay: `terrain`, `sea`, `building-<id>`, `hit-<id>`, `island-monster-<id>`, `sign-<id>`, `breeding-running`.
- Budgets (design 6.2), island only: place module ≤ 20,000 triangles and ≤ 500 KB, ≤ 6 draw calls; `base.glb` ≤ 30,000 triangles and ≤ 1.5 MB; `scatter.glb` ≤ 300 KB; textures ≤ 4.5 MB total. Geometry files carry no images.
- Tiers: high = shadow map 2048, colour textures 1024, normal maps on, pixel ratio cap 1.75, all scatter instances. Low = shadow map 1024, colour 512, normal maps off, pixel ratio cap 1.5, 40 % of scatter instances.
- No full-screen post-processing. No new npm runtime dependency in `apps/web` (dev dependencies for asset tooling are allowed at the repo root).
- No player-facing text is added. The stats readout is development-only text, shown only in rehearsal mode.
- Tasks 1 to 5 run only `pnpm exec vitest run --project @chemimon/web` and `pnpm typecheck`. Playwright e2e uses a shared test database with one runner at a time: only Task 6 runs it, when the controller says the database is free.
- Do not open or print secret files. Subagents do not dispatch subagents.

## Review Focus

1. URL without the switch: the classic scene renders exactly as before and requests nothing under `/assets/island-c/` (Task 4 test `classic variant fetches no island-c file`).
2. `manifest.json` for island C is missing or malformed while the switch is on: the classic island renders, no crash (Task 4 test `missing manifest falls back to classic`).
3. One module file returns 404: that place shows only the base floor, every other file still loads, clicks on its building still work through the hit cylinder (Task 4 test `a failed module leaves the rest loaded`).
4. One texture file fails to load: the slot renders with its flat fallback colour, no crash, no infinite retry (Task 2 test `texture failure keeps the flat colour`).
5. The tier steps down in the middle of a session: geometry is not reloaded, the camera does not move, the shadow map is re-rendered once (Task 3 test `step down keeps scene objects` and Task 4 test `tier change re-renders the shadow once`).

---

### Task 1: Module export from the spike

**Files:**
- Modify: `art/blender/island_c/build.py` (new `--modules DIR` mode; `FLOOR_TOP` 0.03 → 0.025)
- Modify: `art/blender/island_c/textures.py` (write web texture files)
- Create: `art/blender/island_c/pack.mjs` (meshopt compression and manifest numbers, run with node)
- Create: `apps/web/public/assets/island-c/{manifest.json,base.glb,breeding.glb,metal.glb,scatter.glb}` and `materials/<slot>.webp`, `<slot>@512.webp`, `<slot>_n.webp`, `<slot>_mr.webp`
- Test: `apps/web/test/islandCManifest.test.ts`
- Modify: root `package.json` (dev dependencies `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, `meshoptimizer`; script `island-c:pack`)

**Interfaces:**
- Produces `manifest.json`:
  ```json
  {
    "version": 1,
    "slots": ["cobblestone","stone-slabs","grass","rock","brick","sandstone","brass","timber","plaster","slate-roof"],
    "files": {
      "base":     { "file": "base.glb",     "tris": 0, "bytes": 0, "drawCalls": 0, "glows": [] },
      "breeding": { "file": "breeding.glb", "tris": 0, "bytes": 0, "drawCalls": 0, "glows": [{ "kind": "lab", "x": 0, "y": 1.2, "z": 0 }] },
      "metal":    { "file": "metal.glb",    "tris": 0, "bytes": 0, "drawCalls": 0, "glows": [{ "kind": "fire", "x": 0, "y": 0.6, "z": 0 }] }
    },
    "scatter": { "file": "scatter.glb", "bytes": 0, "kinds": [{ "name": "tuft-a", "count": 500, "tris": 24 }] }
  }
  ```
  `glows[].kind` is one of `lantern`, `fire`, `lab`. Glow coordinates are in the file's own space, three.js axes (Y up). Zeros above are placeholders for real measured numbers.
- Material names inside every .glb: `slot:<slot>` for a textured slot, `flat:<name>` for a plain colour (keeps its exported colour), `glass`, `water`, `glow:<kind>`.
- Place files (`breeding`, `metal`) are authored around their own origin (plot centre at 0,0,0, floor top at y = 0.025, front toward +Z) and contain only what stands inside the plot radius. `base.glb` is in world position and holds ground, shore, paths and water for the spike's corner box. `scatter.glb` is in world position, one `EXT_mesh_gpu_instancing` node per kind.
- Instance order inside each scatter kind is a deterministic shuffle (fixed seed), so the first 40 % of a kind is an even, sparse cover.
- UVs are already scaled by the texel-density rule in `textures.py` (metres per tile); the game uses repeat wrapping with repeat 1.

- [ ] **Step 1: Write the failing test** `apps/web/test/islandCManifest.test.ts`. It reads `apps/web/public/assets/island-c/manifest.json` from disk and asserts: `version === 1`; `slots` equals the 10 names above in that order; `files` has `base`, `breeding`, `metal`; each file exists on disk with `statSync(file).size === bytes`; `breeding.tris ≤ 20000`, `metal.tris ≤ 20000`, their `bytes ≤ 500_000`, `drawCalls ≤ 6`; `base.tris ≤ 30000`, `base.bytes ≤ 1_500_000`; `scatter.bytes ≤ 300_000`; every `glows[].kind` is one of the three kinds; for every slot the four texture files exist and their sizes sum to `≤ 4_500_000`; no .glb contains an embedded image (parse the JSON chunk of each .glb and assert `images` is absent or empty).
- [ ] **Step 2: Run it and see it fail** with "ENOENT ... manifest.json". Run: `pnpm exec vitest run --project @chemimon/web islandCManifest`.
- [ ] **Step 3: Add `--modules DIR` to `build.py`.** It builds the same geometry as today, then exports four files instead of one: selection by the report group of each object (`conservatory` → breeding, `forge` → metal, instanced kinds → scatter, everything else → base). Lanterns, props and boulders that stand inside a plot radius go with that plot; the rest go to base. Before export: translate each place's objects so the plot centre is the origin; join meshes per material so a place has ≤ 6 draw calls; rename materials to the naming rule; strip image textures from materials (keep base colour factors as the flat fallback colour of each slot); shuffle instance order with seed 20261127; collect glow points from the existing light list. Set `FLOOR_TOP = 0.025`. Assert the per-file budgets and abort with a message naming the file and the number when one is exceeded.
- [ ] **Step 4: Texture files.** `textures.py` writes, for each of the 10 slots, `<slot>.webp` (1024), `<slot>@512.webp`, `<slot>_n.webp` (512) and `<slot>_mr.webp` (512, G = roughness, B = metalness) into `DIR/materials/`, from the Gemini file in `--textures-dir` when present, else from the stand-in. Use the ffmpeg binary already used by the spike (`--ffmpeg PATH`) or Blender's own WebP writer; quality chosen so the total is ≤ 4.5 MB.
- [ ] **Step 5: `pack.mjs`.** For each .glb in `DIR`: meshopt-compress with `@gltf-transform` (keep `EXT_mesh_gpu_instancing`), then write `manifest.json` with measured `tris`, `bytes`, `drawCalls` (count of primitives), the glow list emitted by Blender (`DIR/glows.json`, deleted after merging) and the scatter kinds with their instance counts.
- [ ] **Step 6: Run the export.** `~/tools/blender-4.5.16-linux-x64/blender -b -t 6 -P art/blender/island_c/build.py -- --modules apps/web/public/assets/island-c --no-render` then `pnpm island-c:pack`. Expected: four .glb files, 40 texture files, `manifest.json`.
- [ ] **Step 7: Run the test and see it pass.** Also confirm `--site` and the old single-file export still work (`--quick --no-render`).
- [ ] **Step 8: Commit** `feat(art): island C module export (base, places, scatter, textures, manifest)`.

### Task 2: Material library

**Files:**
- Create: `apps/web/src/island/c/slots.ts`, `apps/web/src/island/c/materials.ts`
- Test: `apps/web/test/islandCMaterials.test.ts`

**Interfaces:**
- Consumes: material naming rule and texture file names from Task 1.
- Produces:
  - `export const SLOTS = ['cobblestone','stone-slabs','grass','rock','brick','sandstone','brass','timber','plaster','slate-roof'] as const; export type Slot = (typeof SLOTS)[number];`
  - `export type Tier = 'high' | 'low';`
  - `export function textureUrls(slot: Slot, tier: Tier): { map: string; normalMap?: string; mr: string }` (low tier: `@512` colour, no `normalMap`).
  - `export class MaterialLibrary { constructor(load: (url: string) => Promise<Texture>); material(slot: Slot): MeshStandardMaterial; setTier(tier: Tier): Promise<void>; apply(root: Object3D): void; dispose(): void }`. `material(slot)` always returns the same instance per slot. `apply` replaces every mesh material named `slot:<slot>` with the shared instance, copying the original base colour into the shared material once as its flat fallback; other names are left alone. `setTier` loads the tier's textures and swaps them on the shared instances; textures use sRGB for colour, linear for the others, repeat wrapping, anisotropy 4.
- [ ] **Step 1: Write failing tests:** `textureUrls('grass','high')` equals `{ map: '/assets/island-c/materials/grass.webp', normalMap: '/assets/island-c/materials/grass_n.webp', mr: '/assets/island-c/materials/grass_mr.webp' }`; `textureUrls('grass','low')` has `map` ending `grass@512.webp` and no `normalMap`; `apply` on a tree with two meshes named `slot:rock` and one `flat:roof` gives the two the same material instance and leaves the third untouched; `setTier('high')` with a fake loader sets `map`, `normalMap`, `roughnessMap`, `metalnessMap`; `setTier('low')` afterwards clears `normalMap`; `texture failure keeps the flat colour`: a loader that rejects for `rock.webp` leaves `material('rock').map === null`, its colour equal to the copied fallback, and `setTier` resolves without throwing and calls the loader once for that URL.
- [ ] **Step 2: Run and see them fail** ("Cannot find module '../src/island/c/materials'").
- [ ] **Step 3: Implement `slots.ts` and `materials.ts`** to the signatures above.
- [ ] **Step 4: Run and see them pass.** `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(web): island C material library`.

### Task 3: Variant switch and quality tiers

**Files:**
- Create: `apps/web/src/island/c/variant.ts`, `apps/web/src/island/c/tier.ts`, `apps/web/src/island/c/useTier.ts`
- Test: `apps/web/test/islandCTier.test.ts`

**Interfaces:**
- Produces:
  - `export function islandVariant(search: string): 'classic' | 'c'` (`'c'` only when the query has `island=c`).
  - `export function rehearsalEnabled(search: string): boolean` (`island=c` and `rehearsal=1`).
  - `export function forcedTier(search: string): Tier | null` (`tier=high|low`).
  - `export const TIER: Record<Tier, { shadowMap: 2048 | 1024; dprMax: number; scatterFraction: number }> = { high: { shadowMap: 2048, dprMax: 1.75, scatterFraction: 1 }, low: { shadowMap: 1024, dprMax: 1.5, scatterFraction: 0.4 } }`.
  - `export function initialTier(hint: { coarsePointer: boolean; minScreenSide: number }): Tier` (low when the pointer is coarse and the shorter screen side is under 900 CSS px, else high).
  - `export const MEASURE_SECONDS = 4; export const MIN_FPS = 30;`
  - `export function shouldStepDown(frameMs: readonly number[]): boolean` (true when the mean of the samples is above 1000 / 30; false for fewer than 60 samples).
  - `export function useTier(ready: boolean): Tier` (r3f hook: starts at `forcedTier ?? initialTier`, measures frames for `MEASURE_SECONDS` only after `ready` is true, steps high → low at most once, never back up; a forced tier never changes).
- [ ] **Step 1: Write failing tests** for each pure function with the values above (`islandVariant('?island=c&e2e') === 'c'`, `islandVariant('?e2e') === 'classic'`, `initialTier({coarsePointer:true,minScreenSide:390}) === 'low'`, `initialTier({coarsePointer:false,minScreenSide:720}) === 'high'`, `shouldStepDown(Array(120).fill(40)) === true`, `shouldStepDown(Array(120).fill(20)) === false`, `shouldStepDown(Array(10).fill(100)) === false`), and for the hook with the r3f test renderer: `step down keeps scene objects` (advance frames at 40 ms after `ready`; tier becomes `low`; a marker mesh in the scene is the same object before and after), no measurement before `ready`, no second change after stepping down.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** the three files.
- [ ] **Step 4: Run and see them pass.** `pnpm typecheck`.
- [ ] **Step 5: Commit** `feat(web): island C variant switch and quality tiers`.

### Task 4: Island C scene in the game

**Files:**
- Create: `apps/web/src/island/c/manifest.ts`, `apps/web/src/island/c/IslandCScene.tsx`, `apps/web/src/island/c/Modules.tsx`, `apps/web/src/island/c/Glow.tsx`, `apps/web/src/island/c/look.ts`
- Modify: `apps/web/src/lab/LabScreen.tsx` (choose the scene by variant; pixel ratio cap by tier), `apps/web/src/island/Terrain.tsx` and `apps/web/src/island/Buildings.tsx` (accept an optional model source so variant C can supply its own files; classic behaviour unchanged)
- Test: `apps/web/test/islandCScene.test.tsx`

**Interfaces:**
- Consumes: Task 1 manifest, Task 2 `MaterialLibrary`, Task 3 `islandVariant`, `useTier`, `TIER`.
- Produces:
  - `export function useIslandCManifest(): { data?: IslandCManifest; failed: boolean }` (fetches `/assets/island-c/manifest.json` only when called; validates `version === 1` and the `files.base` entry; anything else is `failed`).
  - `look.ts`: the lighting numbers copied from `art/blender/island_c/viewer/index.html` as named constants (sun colour, intensity, elevation and azimuth; fill light; hemisphere light; sky gradient stops; fog factor; tone mapping AgX, exposure 1.0; environment intensity 0.5) plus `MONSTER_FILL` (a neutral fill for monsters, chosen so monster colours stay close to their thumbnails).
  - `<IslandCScene running hudRects />` with the same props as `IslandScene`. It renders sky, fog, lights, the static shadow (map size from the tier), `<Modules />`, `<Glow />`, signs, buildings (hit cylinders and click behaviour from the existing `Buildings`), monsters, controls and the e2e probe.
  - `<Modules tier onReady />`: loads in this order: textures of the tier and `base`, then place files ordered by distance from the start view target, then `scatter`. Place files are positioned at their plot from `LAYOUT`. Each file is wrapped so that a load failure renders nothing for that file. For scatter, each instanced mesh's `count` is `Math.ceil(total × TIER[tier].scatterFraction)`. Calls `onReady` once when every listed file has loaded or failed.
  - `<Glow />`: one instanced additive sprite batch for all glow points and one instanced additive ground-decal batch for `lantern` points (decal at y = 0.03 in world space), sizes and colours per kind in `look.ts`. Both batches have `depthWrite` off and cast no shadow.
- Behaviour rules: the classic `sea` mesh is not rendered in variant C (the base file has the water), but a node named `sea` and a group named `terrain` still exist. Places with no file in the manifest (11 of 13 in this plan) render nothing of their own; their signs, hit cylinders and monsters still render. When `useIslandCManifest().failed` is true, `LabScreen` renders the classic `IslandScene`.
- [ ] **Step 1: Write failing tests** (r3f test renderer, fetch mocked): `classic variant fetches no island-c file` (render with search `''`, assert no request URL contains `/assets/island-c/` and the scene has the classic directional light colour `#fff4e0`); `missing manifest falls back to classic` (404 → classic scene nodes present, no throw); `variant c renders the contract nodes` (`terrain`, `sea`, `building-breeding`, `hit-breeding`, `sign-metal` exist); `a failed module leaves the rest loaded` (`metal.glb` rejects → `breeding` group present, `hit-<id>` for every building present, `onReady` called); `scatter count follows the tier` (kind with 500 instances → `count === 200` on low, `500` on high); `tier change re-renders the shadow once` (`gl.shadowMap.needsUpdate` set exactly once per tier change, shadow map size 2048 → 1024); `glow uses two instanced batches` (exactly 2 instanced meshes under the `glow` group whatever the number of points).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** the files and the two small source changes. Tone mapping is set on the renderer only while variant C is mounted and restored on unmount.
- [ ] **Step 4: Run all web tests and typecheck.** Expected: all pass, including the existing island tests unchanged.
- [ ] **Step 5: Look at it.** Start the dev server of this worktree on a free port, open `/?island=c` in a headless Chromium (software GL is fine for a picture), save screenshots of the corner at the start view and zoomed to distance 9, at 1280x720 and 390x844, into `test-results/island-c/`, view them, and compare with `art/blender/island_c/out/render_beauty.jpg`. Write what differs into the report.
- [ ] **Step 6: Commit** `feat(web): island C scene behind ?island=c`.

### Task 5: Rehearsal mode and stats readout

**Files:**
- Create: `apps/web/src/island/c/Rehearsal.tsx`, `apps/web/src/island/c/StatsOverlay.tsx`, `apps/web/src/island/c/stats.ts`
- Modify: `apps/web/src/island/c/IslandCScene.tsx`, `apps/web/src/lab/LabScreen.tsx` (mount the overlay in rehearsal mode)
- Test: `apps/web/test/islandCRehearsal.test.tsx`

**Interfaces:**
- Consumes: `rehearsalEnabled`, `Modules`, manifest.
- Produces:
  - `export function rehearsalPlan(manifest: IslandCManifest, layout: IslandLayout): { places: { id: string; file: 'breeding' | 'metal'; x: number; z: number; scale: number }[]; scatterCopies: number }`: every building plot gets the `breeding` file and every habitat plot gets the `metal` file, each scaled by `plot.r / sourcePlot.r`; `scatterCopies = 4` (the corner covers about a quarter of the island), each copy rotated by 90° steps around the island centre.
  - `export interface IslandStats { fps: number; frameMs: number; tris: number; drawCalls: number; tier: Tier; dpr: number; monsters: number }` and `export function summarize(frameMs: readonly number[]): { fps: number; frameMs: number }` (mean over the last 120 samples).
  - `<StatsOverlay />`: fixed readout at the bottom left, 14 px monospace on an opaque dark plate with 12 px padding, updated twice per second from `gl.info.render` (triangles, calls) and the frame samples; also sets `window.__islandStats` to the latest `IslandStats`. Rendered only when `rehearsalEnabled`.
- Rule: in rehearsal mode the island total (drawn triangles reported by the renderer minus monsters) should land between 250,000 and 450,000 on the high tier. If the plan above gives less, raise `scatterCopies`; record the final numbers in the report.
- [ ] **Step 1: Write failing tests:** `rehearsalPlan` returns 13 places (6 from `breeding`, 7 from `metal`) at the layout coordinates with the right scales; `summarize(Array(120).fill(20))` is `{ fps: 50, frameMs: 20 }`; the overlay is absent without `rehearsal=1` and present with it; `window.__islandStats.tier` matches the forced tier from `?tier=low`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** Rehearsal copies share geometry and materials (instances of the loaded scenes, not re-downloads).
- [ ] **Step 4: Run all web tests and typecheck.**
- [ ] **Step 5: Measure on this machine** (software GL, so the fps is not meaningful; triangles and draw calls are): open `/?island=c&rehearsal=1&tier=high` and `&tier=low` with every species owned, read `window.__islandStats`, and write the table (tier, triangles, draw calls, monsters) into the report.
- [ ] **Step 6: Commit** `feat(web): island C rehearsal mode and stats readout`.

### Task 6: End-to-end check and hand-over (run only when the test database is free)

**Files:**
- Create: `e2e/island-c.spec.ts`
- Modify: `docs/specs/2026-11-27-island-c-design.md` (append "Rehearsal results" with the Task 5 table and an empty row for the phone)

- [ ] **Step 1: Write the e2e test** using the existing island helpers and the `?e2e` probe with `?island=c`: the island loads, `__island.hasNode('building-breeding')` is true, clicking the breeding building opens its dialog, clicking the market building opens the market dialog, a monster of an owned species is present on the metal plot at y = 0.025, and the classic URL (no switch) makes no request under `/assets/island-c/`. Timeout 150 s.
- [ ] **Step 2: Run** `pnpm e2e -- island-c.spec.ts` and the existing `island.spec.ts`. Expected: both pass.
- [ ] **Step 3: Commit** `test(e2e): island C behind the switch` and the spec update.
