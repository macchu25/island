# Mining island: sharpness and detail Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** The mining island is drawn as sharp as the home island on the same machine, and its ground and scenery carry close-up detail.

**Architecture:** The home island's quality controller (`useQuality`) runs in `MiningScene`; its level sets pixel ratio, shadow map size and the drawn share of plants. The ground shader gains normal maps and height blending. The Blender recipe adds props built with the home recipe's builders and pays for them with lighter pines.

**Tech Stack:** React 19, react-three-fiber, three r187, Blender 4.5 recipe (`art/blender/mining/terrain.py`), `pack.mjs`.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md` section 6.9 (and 6.4, 6.5, 6.8).

## Global Constraints

- Whole island at most 300,000 triangles drawn; terrain file at most 40,000 triangles, 1.5 MB, 8 draw calls; scatter at most 14 kinds, 600 KB.
- The mining island always shows the full texture set (1024 + normal maps), whatever the level.
- No sparkle or glint effects. Desktop only.
- Site discs stay flat within 0.02; plants keep off sites, paths, water (existing pack checks stay).
- Home island behaviour does not change; its tests are the safety net.
- Nothing merged or pushed.

## Review Focus

- A level change on the mining island during a drag or while a room covers the island: no change lands mid-drag (the controller's pointer gate), nothing sampled while paused.
- A GPU whose max texture size is below 4096: the shadow map is capped, never an invalid size.
- devicePixelRatio 1 screens: ratio stays 1 at every level (no supersampling cost).
- Scatter share at level 0: plants thin evenly (shuffled order), no kind disappears entirely when it has 2+ copies.
- Ground shader with the low texture set or a failed normal map: the library's flat normal placeholder gives the old flat look, no black ground.

---

### Task 1: Quality ladder on the mining island

**Files:** Modify `apps/web/src/mining/MiningScene.tsx`, `apps/web/src/mining/Terrain.tsx`, `apps/web/src/island/c/IslandCScene.tsx` (`SunLight` gets an optional `mapSize`); Test `apps/web/test/miningQuality.test.tsx`, `apps/web/test/miningTerrain.test.tsx`.

**Interfaces — Produces:**
- `miningShadowMap(level: Level, maxTextureSize: number): number` in `apps/web/src/mining/frame.ts` = `min(2 * LEVELS[level].shadowMap, 4096, maxTextureSize)`.
- `scatterCount(total: number, level: Level): number` in `apps/web/src/mining/Terrain.tsx` = `total < 2 ? total : max(2, ceil(total * LEVELS[level].scatterFraction))`.
- `Scatter({ file, level })`; `MiningScene` no longer exports `MINING_DPR`.

- [ ] Tests first: `miningShadowMap` values (4→4096, 3→4096, 2→2048, 1→2048, 0→1024; cap 2048 → 2048); `scatterCount` (100@4→100, 100@0→15, 3@0→2, 1@0→1); `MiningScene` rendered with `?quality=4` and `devicePixelRatio` 2 reports ratio 1.75 through `onDpr`, with `?quality=0` reports 1; the sun's `shadow.mapSize` follows the level; scatter meshes' `count` follows the level.
- [ ] Run, see them fail. Implement. Run, see them pass. Commit.

### Task 2: Ground shader: normal maps, height blend, macro variation

**Files:** Modify `apps/web/src/mining/terrainMaterial.ts`; Test `apps/web/test/terrainMaterial.test.ts`.

**Interfaces — Produces:** `TerrainUniforms` gains `nGrass, nRock, nSand: { value: Texture | null }`; `userData.sync(library)` also copies each slot's `normalMap`. Constants `TERRAIN_BLEND_DEPTH = 0.2`, `TERRAIN_MACRO_TILE = 0.031`.

- [ ] Tests first: the compiled fragment source samples the three normal uniforms and replaces `#include <normal_fragment_maps>`; `sync` copies colour and normal maps of grass, rock, plaster; the vertex shader is unchanged in attributes (`uv1`).
- [ ] Shader: weights `w_i` from the file; height `h_i` = luminance of colour sample `i`; blended weight = `max(w_i + h_i * w_i ... )` standard height blend: `b_i = w_i * max(h_i + w_i - (max_j(h_j + w_j) - DEPTH), 0)`, normalised; colour and normal use `b_i`. Normal: tangent = world +x, bitangent = world +z, projected on the surface normal, in view space. Macro: `1 + 0.22 * (texture(tRock, vGround * MACRO).g - 0.5)` on the colour.
- [ ] Verify in a browser shot (software GL) that the ground is lit, not black, at `?quality=4`. Commit.

### Task 3: Scenery detail in the recipe

**Files:** Modify `art/blender/mining/terrain.py`, `art/blender/mining/pack.mjs`; rebuilt `apps/web/public/assets/mining/{terrain.glb,scatter.glb,manifest.json}`; Test `apps/web/test/miningAssets.test.ts`.

- [ ] Tests first (`miningAssets.test.ts`): manifest `terrain.props` lists counts with `lanterns >= 8`, `signposts >= 3`, `fences >= 2`, `crates >= 3`, `boat = 1`; scatter has kinds `pebble-a` with at least 600 copies (path edging) and a reed kind; drawn triangles of terrain + scatter at most 170,000 (leaves 130,000 for 8 mines).
- [ ] Recipe: richer tints; lighter pines (own protos, 7 tiers); path edging stones; reeds and stones on the river banks; lantern posts every ~9 units on paths (lamp box emissive, no light); signposts at forks; bridge rails; crates, barrels, a rowboat at the pier; logs and stumps at wood edges; shore rock clusters on the back coast. All props keep 0.4 clear of site discs and are merged by material into the `pier`/`props` nodes.
- [ ] Run Blender, `pnpm mining:pack`, tests pass. Shots. Commit.

### Task 4: Mỏ sắt detail and the evidence shots

**Files:** Modify `art/blender/mining/build.py` if the close shot at ratio 1.75 still lacks detail; rebuilt `iron.glb`. Shots in `~/.cache/chemimon-mining-sharp-shots/`.

- [ ] Close shot of Mỏ sắt at device scale 2, `?quality=4`. Add ore heaps, a short rail with sleepers, a tool rack and a timber stack within the 20,000 triangle limit when needed; pack checks (flat yards, crate point) stay green.
- [ ] Whole gate: web unit, typecheck, content check, full e2e. Rebuild the play-test build.
