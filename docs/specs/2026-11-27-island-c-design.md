# Island C: rebuild the home island as a detailed 3D scene

Status: DRAFT for user approval. Nothing here is built except the throwaway sample corner (`art/blender/island_c/`, commits d952a82 and aa3b12e on branch `island-c`).

## 1. Intent

The user rejected the current island as childish. They picked painting C-A (`art/gemini/island/island-c-a.png`, branch `art-gemini`): an alchemist's workshop island at golden hour, with stone, timber, brass, glass, cobbled paths, pines and a rocky shore. They asked whether the painting could be rebuilt in Blender, saw a sample corner, and accepted the direction.

The island is the first thing a player sees and the screen they spend the most time on. It must look like a finished game, and it must still be the same playable board: same places, same clicks, same monsters.

## 2. Goals, non-goals, anti-goals

Goals
- G1. The whole island (7 habitats, 6 buildings, shore, sea, sky) matches the painting's style closely enough that the user accepts it side by side with the painting from the game camera.
- G2. What the player sees in the browser is what was approved. The look is judged in the game engine (three.js), never in a Blender render.
- G3. Every gameplay contract of the current island keeps working with no change to game logic (section 4).
- G4. Runs at ≥ 55 fps mean on desktop and ≥ 30 fps on a mid-range phone with all 46 species on the island (the existing targets in README).
- G5. Textures can be swapped (stand-ins today, Gemini Batch 5 later) without re-exporting models.
- G6. The island can grow later without redoing finished work: adding detail to one place, adding a place, or enlarging the land touches only the files named in 6.7.

Non-goals
- Day/night cycle, weather, animated water simulation, animated trees.
- New buildings, new habitats, layout changes, new gameplay.
- The mining dock redesign (ship trip to mining islands). The dock building stays the entry point; that feature gets its own design.
- Restyling monsters. They stay flat-colour models with no textures. (Changed later, outside this design: since
  2026-12-03 the soft parts are one fused skin with vertex colours and the monsters carry effects; see
  `2026-11-20-island-and-models.md`, section 3.)
- Rooms (they stay sci-fi style 4).

Anti-goals (a failure even if it "works")
- A scene that looks good in Blender but pale and flat in the game.
- A phone that cannot hold 30 fps, or a first load that leaves the player looking at an empty sea for many seconds.
- Monsters that are hard to see, or whose colours shift so that a chemical no longer looks like itself (copper must stay copper).
- A habitat floor cluttered with props so that monsters overlap scenery.
- Shipping a half-old, half-new island to players.

## 3. Facts the design rests on (measured in the repo)

- Camera: map-style controls: pan, zoom (distance 7 to 120), tilt (polar 0.35 to 1.1 rad) and free rotation around the vertical axis. Because the player can rotate and zoom to 7 units, a pre-rendered painted background cannot be used. The island must be real geometry.
- Current island: one `island.glb` (1.35 MB, budget ≤ 60,000 triangles, flat colours, no textures) plus 6 building files (53 to 152 KB each). Total about 2 MB.
- Layout: `apps/web/src/island/layout.json` is the single source of truth, read by both the web code and the Blender scripts.
- Monsters: one instance per owned species, up to 46, each ≤ 5,000 triangles, standing at floor height 0.025 on a hex lattice inside 0.82 × the habitat radius.
- Sample corner (2 of 13 places plus shore): 82,493 triangles drawn, of which 43,741 are instanced copies; 3.63 MB; 28 embedded images; 10 texture slots. Self-estimate: about 60 % of the painting with stand-in textures.
- The sample viewer (three.js) is paler than the Blender render: no bloom, weak lantern pools.

## 4. Contracts that must not change

| Contract | Value |
|---|---|
| Places and sizes | `layout.json` unchanged: island ellipse, 6 buildings, 7 habitats with their x, z, r |
| Habitat floor | flat, top at y = 0.025; inside 0.8 × r nothing taller than 0.1; scenery only on the rim |
| Building plot | model stays inside its radius r, origin at base centre, front faces +Z, height 2.5 to 5.0 (the click volume is sized from the model's top) |
| Asset keys | manifest keys `island`, `breeding`, `extractor`, `codex`, `market`, `dock`, `workshop` keep working; new keys are additions |
| Scene names used by code and tests | `building-<id>`, `hit-<id>`, `island-monster-<id>`, `sign-<id>`, `breeding-running`, `terrain`, `sea` |
| Camera limits and start view | unchanged |
| Fallback | if an asset is missing or fails, the current primitive fallback still renders |
| Signs, blob shadows, running glow | still readable on the new ground |

## 5. Approaches considered

A. One big scene, one file. Extend the sample script to the whole island and export a single .glb with embedded textures.
- Simple. But the file would be about 15 to 20 MB with every texture embedded, nothing shows until all of it has loaded, and a texture swap needs a full re-export.

B. Base + zone modules + shared material library (chosen).
- `island-base` (terrain, shore, paths, sea), one module per place (13), and one shared scatter set (grass, flowers, pebbles, pines). Models carry material slot names only; textures are separate files loaded once by a material library in the game.
- Base shows first, places fill in. Textures are downloaded once and shared. A texture swap is a file swap. Each module has its own budget and can be built and reviewed alone.
- Cost: a loader that maps slot names to materials, and a contract for slot names.

C. Painted background with 3D only for monsters and buildings.
- Would match the painting exactly, at almost no rendering cost. Ruled out by the camera (rotation and zoom to 7 units), unless the camera is locked, which is a gameplay change the user has not asked for.

Chosen: B. Reason: it is the only one that meets G2, G4 and G5 together.

## 6. Design

### 6.1 Assets
- Source stays scripted Blender (existing rule: recipes are the source, .glb is committed build output). The sample script is rewritten as a package, one recipe per place, sharing helpers. The sample corner's code is reference, not a base to patch (it is a spike).
- Files under `apps/web/public/assets/island-c/`: `base.glb`, 13 place modules, `scatter.glb` (the instanced kinds), `materials/<slot>.webp` plus `<slot>_n.webp` and `<slot>_mr.webp`, and a manifest listing files, triangle counts and bytes.
- Material slots (10): cobblestone, stone-slabs, grass, rock, brick, sandstone, brass, timber, plaster, slate-roof. Glass, water, glow and flat colours are code-defined materials, not texture slots.
- Texture sizes: colour 1024 px, normal and roughness/metal 512 px. Stand-ins ship until Gemini Batch 5 arrives; the swap is a file replacement plus a visual check.
- Gemini delivers colour only: seamless square tiles, 1024 px (`docs/art-requests.md`, Batch 5). Normal and roughness/metal maps are derived from the colour image by the existing script (`art/blender/island_c/textures.py`), which also holds the one texel-density rule: metres per tile for each slot (for example cobblestone 2.4 m, grass 7.0 m, brick 1.6 m). Every module uses those scales.
- Painting versus contract: the painting is a style reference, not a layout. Where the painting shows a building larger or taller than its plot allows (radius r, height 2.5 to 5.0), the contract wins and the model is designed to fit.

### 6.2 Budgets (replace the old island budgets in `docs/specs/2026-11-20-island-and-models.md`)

All numbers are for the island only. Monsters, their labels and their blob shadows are extra (worst case 46 × 5,000 = 230,000 triangles) and are already in the game today. These are starting numbers: step 2 (performance rehearsal) confirms or changes them before more modelling is done.

| Item | High tier | Low tier |
|---|---|---|
| Island triangles drawn (instances counted each time) | ≤ 450,000 | ≤ 250,000 |
| of which unique geometry (base + 13 places) | ≤ 225,000 | same files |
| of which scatter instances | ≤ 225,000 | ≤ 25,000 |
| Draw calls, island only | ≤ 150 | ≤ 110 |
| Shadow map (static, rendered once after load) | 2048 px | 1024 px |
| Colour textures | 1024 px | 512 px |
| Normal maps | on (512 px) | off |
| Texture memory on the GPU (10 slots, with mipmaps) | about 85 MB | about 28 MB |
| Pixel ratio cap | 1.75 | 1.5 |

Per file: place module ≤ 20,000 triangles (average ≤ 15,000) and ≤ 500 KB; `base.glb` ≤ 30,000 triangles and ≤ 1.5 MB; `scatter.glb` ≤ 300 KB; textures ≤ 4.5 MB in total. Geometry files carry no images and use meshopt compression. Download, island total: ≤ 14 MB (about 2 MB today).

Draw-call rule: every module is merged by material at export, at most 6 draw calls per module. Each scatter kind is one instanced draw call. All glow sprites are one instanced draw call, and all light-pool decals are one.

If step 2 shows the low tier cannot hold 30 fps, the fallbacks are, in order: fewer scatter instances; a decimated copy of each module for the low tier (the "same files" rule is dropped); KTX2/Basis compressed textures (cuts texture memory to about a quarter, costs a transcoder download).

Shadows: the island casts one static shadow map. Monsters keep their blob shadows as today.

### 6.3 Quality tiers
- Two tiers. The low tier draws about 40 % of the scatter instances (the instance lists are ordered so that a prefix of each list is a valid sparse version), drops normal maps and uses the smaller shadow map.
- Choice: start from a device hint (coarse pointer and small screen → low). After every island file has finished loading and textures are uploaded, measure frame time for a few seconds and step down once if the mean is under 30 fps. Never step up during a session. No settings UI in this project.
- Reference phone for the 30 fps target: the user's own phone (model to be named by the user). Until then, plan for a Snapdragon 6-series class Android phone at pixel ratio 1.5.

### 6.4 Look in the game engine
- Lighting copies the sample viewer's numbers: low warm sun (about 17° elevation), cool fill, sunset gradient sky, AgX tone mapping, fog toward the horizon colour.
- No full-screen post-processing (bloom) because of the phone budget. Lantern, fire and glass glow use two cheap pieces instead: additive glow sprites at the light sources and additive light-pool decals on the ground under lanterns.
- Monster readability: monsters get a neutral fill light or an environment contribution so their colours stay close to their thumbnails under the warm sun. Acceptance: a screenshot of all 46 on the island is reviewed against the thumbnail sheet; any species the user cannot recognise is a defect.
- Water: one mesh, deep-teal gradient, scrolling normal map, foam ring baked into vertex colour. No reflection pass.

### 6.5 Loading
- Order: material library and `base.glb` first, then place modules by distance from the start view, then scatter. Until a module arrives, its place shows the flat floor from the base (never an empty hole). The existing primitive fallback remains for failures.

### 6.6 Rollout
- Built behind a switch (URL flag in development). Players keep the current island until all 13 places, the base and the look pass review. Then the default flips in one change and the old island files are removed in a follow-up.

### 6.7 Extending later (user requirement, 2026-11-27)

Rules that make this possible:
- Every place module is authored around its own origin and is positioned by the game from `layout.json`. A module never contains ground, paths or scenery that belongs to a neighbour.
- `base.glb` (terrain, shore, paths, sea) is generated by script from `layout.json` alone: the island ellipse, the place positions and radii. It contains no hand-placed detail that a re-run would lose. Scatter positions are generated from a fixed seed and avoid every place radius.
- Camera limits, the start view, the shadow box and the fog distances are already computed from `layout.json` in the game.

| Change | Files rebuilt | Files untouched |
|---|---|---|
| More detail inside one place | that place's module (1 of 13) | everything else |
| A new place on the existing land | `layout.json` entry, 1 new module, `base.glb` re-run (new plot, new path), scatter re-run | the other 13 modules, textures |
| Moving a place | `layout.json`, `base.glb` re-run, scatter re-run | every module, including the moved one |
| Larger island (bigger ellipse, new shore) | `layout.json`, `base.glb` re-run, scatter re-run | all place modules, textures |
| A separate island (for example a mining island) | its own layout file, its own base and modules | the home island; it reuses the material library and the scatter kinds |
| New material (for example marble) | 1 new texture slot (3 files) | all existing modules |

What does force a full rebuild: a new art style (a different painting), or a change to the texel-density rule.

The limit on growth is the triangle and download budget in 6.2, not rework: each new place adds up to 20,000 triangles and up to 500 KB. A separate island is a separate scene and has its own budget.

## 7. Order of work (each step ends with something the user can look at)

1. Engine slice: material library, loader, lighting, tiers and loading order in the game, using the sample corner's two places re-exported in the new format. Result: the corner inside the real game behind the switch.
2. Performance rehearsal: the corner's density repeated over the whole island with 46 monsters, measured on desktop and on the user's phone. The tier numbers in 6.2 are confirmed or changed here, before any more modelling.
3. Base: whole terrain, shore, paths, sea.
4. Places in batches of 3 to 4, each with its crop of the painting as reference (the crop boxes come from `art/reference/island-guide.json`). Order: the remaining habitats first (quarry, crystal, spring, gas, noble, halogen), then buildings (extractor, codex, market, dock, workshop).
5. Texture swap when Batch 5 arrives (any time after step 1).
6. Whole-island review with the user, flip the default, remove old files.

## 8. Risks

- Performance on phones is the main risk; step 2 exists to find out early. The fallbacks are listed in 6.2.
- The game look may stay behind the Blender look without bloom. Step 1 shows this on the first day; the user judges it there.
- Stand-in textures cap the quality at about 60 % of the painting until Batch 5 arrives.
- 13 hand-scripted places is a lot of modelling. Each place is reviewed against its painting crop, and the batch size keeps a bad direction from spreading.

## 9. Left to the builder

File and function layout of the Blender package; exact instance counts per place inside the budgets; glow sprite and decal sizes; the frame-time measurement window; test names. Unit tests must cover: manifest and budget guards, slot-name mapping, tier selection, loading order, and the floor contract (nothing taller than 0.1 inside 0.8 × r) checked from the exported files.

## 10. Calls made by the designer (not by the user)

- Approach B and the two-tier scheme.
- No bloom; sprites and decals instead.
- Download budget grows from about 2 MB to ≤ 14 MB.
- Budgets are island-only and provisional until the phone rehearsal (step 2).
- Derived normal and roughness maps; no KTX2 in the first pass.
- The layout contract wins over the painting where they disagree.
- Old island stays for players until the whole new island is accepted.
- Floor height stays 0.025 (the sample used 0.03 and must be corrected).

## 11. Rehearsal results (plan 1, step 2)

Measured 2026-11-27 with `?island=c&rehearsal=1`: the finished corner repeated over all 13 plots (4 turned copies of base and scatter, the breeding file on every building plot, the metal file on every habitat plot), 46 species on the island, start view, shadow pass excluded. Triangle and draw-call numbers do not depend on the device.

| Tier | Island triangles | Total triangles | Draw calls: total / island | Pixel ratio cap |
|---|---|---|---|---|
| High | 354,902 | 480,790 | 613 / 186 | 1.75 |
| Low | 265,470 | 391,358 | 613 / 186 | 1.5 |

Re-measured after the final fix wave (same method): glass is now single-sided, so each of the 6 breeding copies drops its second glass pass (516 triangles, 1 call). Before: high 357,998 / 483,886 / 619 / 192, low 268,566 / 394,454 / 619 / 192.

Monsters alone: 125,888 triangles and 427 draw calls for 46 species (each monster has up to 8 materials, plus its label, badge and blob shadow).

Frame rate:

| Device | Tier | fps (mean) | Stalls over 1 s | Notes |
|---|---|---|---|---|
| Development machine, software GL | high | 8.6 | not recorded | not meaningful: no GPU |
| Owner's phone (model to be named) | | | | to be measured by the owner |

Findings so far:
- The low tier in this rehearsal is 265,470 island triangles, above the 250,000 starting budget in 6.2: unique geometry is 225,000-class already, so the low tier needs either fewer scatter instances than 40 % or lighter place modules.
- Island draw calls are 186 in the rehearsal because base and scatter are each drawn 4 times; a real island draws them once (about 110 expected). 
- Draw calls are dominated by the monsters (427 of 613), not by the island. If the phone misses 30 fps, the first thing to reduce is the number of materials per monster, not island detail.
- The breeding file draws 9,718 triangles and 6 calls at run time, as in the manifest (its glass was drawn in two passes, 10,234 and 7, until it became single-sided).

The budgets in 6.2 stay provisional until the phone row above is filled in.

## 12. Desktop only (user decision, 2026-11-27)

The user stated that the game is not a phone app: phones are out of scope. Effects on this design:
- G4 becomes: at least 55 fps mean on a desktop with a discrete or recent integrated GPU, with all 46 species on the island. The 30 fps phone target is dropped.
- The low tier stays only as a safety net for weak desktop graphics (measure, then step down once). Its numbers no longer need to fit a phone. The device hint "coarse pointer and small screen starts low" stays harmless and gets no further work.
- The phone row in section 11 is replaced by a desktop reading from the owner's machine. The budgets in 6.2 can be raised after that reading: the high tier is the normal case.
- No further phone layout or phone measurement work in any plan.

## 13. Open after the rehearsal (user feedback, 2026-11-27)

- "The island is a bit small": with detailed buildings the 13 places look cramped on the current layout (island ellipse 21 x 17, plots 2.2 to 5.0). A larger island needs its own layout file for island C (the classic island's files are authored for the current layout). Size to be agreed with the user before the base is built.
- Camera: the game uses map controls (left drag pans, right drag rotates, wheel zooms). The sample viewer rotated on left drag. Which scheme the game should use is the user's call.

## 14. Island C is the main map; the old map goes (user decision, 2026-11-27)

"Use the new map as the main one, drop the old map." Effects:
- Island C is the default map as of 2026-11-28 (the owner asked for everything to be merged). Until the base and all 13 places are built, the unbuilt plots show stand-ins: the finished corner's content repeated (`standins=0` shows only what is really built). The classic island is reachable only with `island=classic`; it is deleted when the full island C exists, and until then it only has to keep working (the e2e gate specs still run on it).
- No fallback to the classic island is kept after the flip; the primitive fallback island remains for file failures.

## 15. Freeze on the owner's desktop (reported 2026-11-27)

"Right after the new map loads I can drag it for a moment, then the map freezes." Not reproduced under software GL. Response: a five-level quality ladder that starts low and climbs while the frame rate allows, a render pixel budget per level (the old high tier could render 11 megapixels on a 2560x1440 monitor), recovery from a lost WebGL context, and a readout that names the GPU and shows the time since the last frame. This replaces the two tiers of section 6.3. Fix round (2026-11-28): level changes never change a shader program (normal maps off means a shared 1x1 flat normal texture; the sun casts at every level, level 0 with a 512 static shadow map instead of none) and land in stages, one texture upload per frame.

### 15.1 What the freeze turned out to be (2026-11-28)

Two causes were found by reading the code; neither shows under software GL.
1. Camera controls (the leading cause of "after one drag the map stands still"). drei's MapControls disconnects and reconnects its pointer listeners whenever its `onStart` / `onChange` props change identity (drei core/MapControls.js, one effect for connect, dispose and callbacks). The island passed new functions on every render. A re-render during a drag removed the document `pointerup` listener while a pointer was still recorded, so the controls stayed in the PAN state: every later drag and the wheel were ignored until a reload. Island C re-renders often in the first seconds after load (quality changes), which is why it showed there; the classic island had the same latent bug. Fixed with stable callbacks.
2. Level changes done in one frame: switching normal maps or the sun's shadow on or off changed the shader program key of every material (a synchronous recompile), and two dozen textures were uploaded in one draw. Fixed by construction: one program set for the session (a flat 1x1 normal texture instead of no normal map; level 0 keeps a 512 static shadow map), one texture upload per frame before materials switch, change steps on separate frames.

URL switches (no UI, harmless to players): `stats=1` readout, `quality=0..4|auto`, `water=1`, `standins=0`, `island=classic`. The earlier names `?island=c` and "rehearsal" in this document and in plan 1 refer to what is now the default map and the stand-in layout.
