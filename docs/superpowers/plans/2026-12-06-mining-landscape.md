# Mining Landscape Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The mining island becomes one natural, larger landscape: a height-field ground whose ground kinds blend, a coast, a river, paths, a pier and scattered plants, with Mỏ sắt set into a hillside.

**Architecture:** `apps/web/src/mining/layout.json` gets one `scale` number and site heights; web and Blender read it through the same rule. A Blender recipe (`art/blender/mining/terrain.py`) builds `terrain.glb` (height field with per-vertex splat weights and tint, river water, shore rocks, pier) and `scatter.glb` (GPU-instanced plants and stones); `pack.mjs` compresses them and lists them in the mining manifest. The game draws the terrain with one splat material fed by the shared slot material library, and falls back to the flat stand-in ground when the file is missing.

**Tech Stack:** Blender 4.5 Python (headless), gltf-transform + meshopt, React 19, react-three-fiber, three.js, vitest, Playwright.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md` sections 6.2, 6.4, 6.5, 6.6 step 3 and 6.8 (the owner's feedback of 2026-12-06).

## Global Constraints

- Desktop only. No sparkle effects. Glow kinds only `lantern` and `fire`.
- The home island requests nothing under `/assets/mining/`; its first load does not grow. No tracked file under `apps/web/public/assets/island-c/` or `art/blender/island_c/` changes.
- Budget (spec 6.5): terrain at most 40,000 triangles and 1.5 MB; island draw calls (without monsters) at most 120; whole island at most 300,000 triangles; first sail download at most 8 MB.
- Island size is one number: `scale` in `layout.json` (first value 1.5). Site radii and yards do not scale.
- At the start view a mine is at least as wide on screen as before this plan (baseline: Mỏ sắt 205 px of 1600).
- A missing or broken terrain or scatter file leaves the island playable on the flat stand-in ground.
- Commits carry only the repo-local noreply identity. No merge, no push.
- One heavy job at a time: never Blender while a Playwright or vitest gate runs; e2e on ports 3131/5283.
- The 7 other mines stay stand-ins (the look gate is still closed); the quality ladder is not mounted (ruling in the ledger).

## Review Focus

1. A site above sea level (y > 0): monsters, crates, sign, click volume, fog, camera focus and the mine model all stand at the site's height, not at 0.
2. Terrain file missing, broken, or failing to load: flat ground, stand-in floor discs back, the trip loop works.
3. A texture set switch in the shared library (the home island's level change, then a sail): the terrain shows the new set, never a stale or disposed texture.
4. Ten swaps between the islands: GPU geometry and texture counts do not grow with the terrain and scatter loaded.
5. The camera: start view near the pier with mines no smaller than before; zoom out reaches the whole island; pan limit follows the scaled outline.

---

### Task 1: One size number and site heights; everything stands at its site's height

**Files:**
- Modify: `apps/web/src/mining/layout.json`, `apps/web/src/mining/layout.ts`, `apps/web/src/mining/frame.ts`, `apps/web/src/island/camera.ts`, `apps/web/src/island/IslandControls.tsx`, `apps/web/src/mining/MiningScene.tsx`
- Test: `apps/web/test/miningLayout.test.ts`, `apps/web/test/miningFrame.test.ts`, `apps/web/test/islandControls.test.tsx`, `apps/web/test/miningScene.test.tsx`, `e2e/mining-island.spec.ts`

**Interfaces:**
- Produces: `layout.json` `{ scale: number, island, pier, sites }` where `island`, `pier` and site `x`/`z` are base numbers; `scaleLayout(raw): MiningLayout` in `layout.ts` (multiplies island `rx`/`rz`, pier `x`/`z` and site `x`/`z` by `scale`; `r`, `y`, yards unchanged); `MINING_LAYOUT = scaleLayout(JSON.parse(raw))`.
- Produces: `CameraFrame.start?: Vector3[]` (points of the start view; `points` stays "everything", used for the zoom-out limit); `CameraFocus.y?: number` (focus height).
- Site heights (y): sand 0.3, salt 0.3, gold 0.8, well 1.0, iron 2.0, air 3.0, copper 3.6, volcano 4.6; pier 0.

- [ ] Step 1: failing tests. `miningLayout`: with scale 1.5 the island is 45 x 36, iron is at (21, 3) with r 5 and its yards unchanged; every site (with its radius) is inside the ellipse; sites do not overlap; heights rise with distance from the pier in the order above. `miningFrame`: `start` holds the pier and the sites with z > 0 only; `points` holds all. `islandControls`: `resizePlan` zoom-out limit shows every point of `points` while the start view fits only `start`; a focus with `y` moves the target's height.
- [ ] Step 2: run them, expect FAIL.
- [ ] Step 3: implement. `resizePlan`: start view from `frame.start ?? frame.points`; `maxDistance = min(CAMERA_LIMITS.maxDistance, max(start distance x ZOOM_OUT_FACTOR, distance that fits frame.points from the island centre))`. Shadow box scaled by `scale`; mining shadow map 2048.
- [ ] Step 4: tests pass; whole web suite green; e2e coordinates read from the layout, not literals.
- [ ] Step 5: commit `feat(mining): one size number for the island; sites have heights`.

### Task 2: The terrain in the game, Mỏ sắt in a hillside (look checkpoint)

**Files:**
- Create: `art/blender/mining/terrain.py`, `apps/web/src/mining/Terrain.tsx`, `apps/web/src/mining/terrainMaterial.ts`, `apps/web/public/assets/mining/terrain.glb`
- Modify: `art/blender/mining/pack.mjs`, `art/blender/mining/build.py` (no dust apron; reads the scaled layout), `apps/web/src/mining/manifest.ts`, `apps/web/src/mining/MiningScene.tsx`, `apps/web/src/mining/Sites.tsx`, `package.json` (`mining:terrain`)
- Test: `apps/web/test/terrainMaterial.test.ts`, `apps/web/test/miningTerrain.test.tsx`, `apps/web/test/miningManifest.test.ts`, `apps/web/test/miningAssets.test.ts`, `e2e/mining-island.spec.ts`

**Interfaces:**
- Consumes: Task 1's scaled layout and heights.
- Produces: manifest `terrain?: { file, tris, bytes, drawCalls }` (parsed to `MiningManifest.terrain: IslandCFile | null`); `terrain.glb` node `terrain` with material `look:terrain`, `COLOR_0` tint, `TEXCOORD_1` = (rock weight, sand weight), grass weight = 1 - both.
- Produces: `terrainMaterial(): MeshStandardMaterial` with `userData.sync(library)` setting the three colour maps from the library's `grass`, `rock`, `sandstone` slot materials; world-space tiling `TERRAIN_TILE = 0.22`.
- Terrain rules (recipe): flat at the site's y inside its radius, blended over 3.0 outside; a site with `rise` in the layout (iron: 2.2) lifts the ground behind it; shore falls below the sea over the outer 7% of the irregular outline; grid step 0.6; each site tints the ground around it with a noisy edge.

- [ ] Step 1: failing tests. `terrainMaterial`: `onBeforeCompile` adds three samplers and the weight attribute to a shader that has `#include <map_fragment>`; `sync` takes the maps the library shows now and follows a set switch (real library, fake loader). `miningTerrain`: with `terrain` in the manifest the scene has node `mining-terrain`, no flat `mining-ground` and no `floor-<id>` discs; without it, or when the file fails, the flat ground and the discs are there. `miningManifest`: `terrain` parsed, broken → null. `miningAssets`: shipped terrain inside the budget, and its height at every site centre within 0.02 of the layout's y (positions read from the uncompressed check written by the pack into the manifest as `siteY`).
- [ ] Step 2: run, expect FAIL.
- [ ] Step 3: write `terrain.py` and the pack entry; build; pack.
- [ ] Step 4: web code; tests pass; rebuild Mỏ sắt without the apron.
- [ ] Step 5: play-test build; screenshots by the owner's route (start view, Mỏ sắt close, whole island); judge against the home island shot; iterate the recipe (not the tests) until the ground reads as one landscape. Post the shots and the link to the owner with the size question; do not wait.
- [ ] Step 6: commit `feat(mining): a height-field ground with blended ground kinds; Mỏ sắt in a hillside`.

### Task 3: River, paths, shore rocks, pier

**Files:**
- Modify: `art/blender/mining/terrain.py`, `apps/web/src/mining/Terrain.tsx`, `apps/web/src/mining/MiningScene.tsx`, `apps/web/public/assets/mining/terrain.glb`
- Test: `apps/web/test/miningAssets.test.ts`, `apps/web/test/miningTerrain.test.tsx`

**Interfaces:**
- Consumes: Task 2's terrain file and loader.
- Produces: `terrain.glb` nodes `river` (material `water`, the home island's water look), `shore` (`slot:rock`), `pier` (`slot:timber`), all in island space; paths are painted into the terrain's tint and sand weight and graded (no extra mesh).

- [ ] Step 1: failing tests: shipped file has nodes `river`, `shore`, `pier`; draw calls at most 8; the river mesh's lowest and highest ends are near the sea and near the volcano site; the pier stands at the layout's pier point; with the terrain loaded the scene has no plank stand-in pier.
- [ ] Step 2: run, expect FAIL. Step 3: recipe + loader. Step 4: tests pass, shots judged. Step 5: commit `feat(mining): river, paths, shore rocks and a pier`.

### Task 4: Scattered plants and stones

**Files:**
- Create: `apps/web/public/assets/mining/scatter.glb`
- Modify: `art/blender/mining/terrain.py`, `art/blender/mining/pack.mjs`, `apps/web/src/mining/manifest.ts`, `apps/web/src/mining/Terrain.tsx`
- Test: `apps/web/test/miningAssets.test.ts`, `apps/web/test/miningTerrain.test.tsx`, `apps/web/test/miningManifest.test.ts`

**Interfaces:**
- Consumes: the home recipe's kind builders (`pine_geom`, `bush_geom`, `tuft_geom`, `flower_geom`, pebble) through the private module; Task 2's weights for density.
- Produces: manifest `scatter?: { file, bytes, kinds: { name, count, tris }[] }` (same shape as the home island's); `scatter.glb` with one `EXT_mesh_gpu_instancing` node per kind.
- Rules: density of a plant kind follows the grass weight, stones follow the rock weight; nothing inside a site radius, on a path, in the river or under water; at most 14 kinds (one draw call each).

- [ ] Step 1: failing tests: shipped scatter has at most 14 kinds, every instance outside every site radius and inside the outline; the scene draws node `mining-scatter` when listed and nothing when missing or failing.
- [ ] Step 2: run, expect FAIL. Step 3: recipe, pack, loader. Step 4: tests pass, shots judged. Step 5: commit `feat(mining): plants and stones follow the ground kinds`.

## After the tasks

Whole gate (unit, typecheck, content, full e2e), review package from `e0dfeb7`, one fresh reviewer on the most capable model, one fix pass, minors to the ledger. Rebuild the play-test build. Final message: rulings and deferred minors of this plan, and the open owner decisions.
