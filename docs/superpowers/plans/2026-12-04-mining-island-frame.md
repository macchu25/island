# Mining Island, Part B1: Playable Frame Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Behind the URL switch `mining=1`, the dock sails the player to a separate 3D mining island made of stand-in shapes, where the whole trip loop (permit, send, watch the monster work, collect, sail home) is playable.

**Architecture:** The mining island is its own scene with its own layout file and its own content components, mounted instead of the home island (one island at a time). It shares the home island's engine layer (camera fitting and limits, lights, sky, signs, monster models and effects, the e2e probe), which gains a layout argument with the home layout as default. Trip rules, the trip setup block and all API calls come unchanged from Lát A. No Blender files and no asset loader in this part: every shape is a three.js primitive.

**Tech Stack:** React 19, react-three-fiber, drei MapControls, zustand, TanStack Query, vitest + @react-three/test-renderer, Playwright.

**Spec:** `docs/specs/2026-12-04-mining-island-design.md`, section 6 (this plan covers step 1 of 6.6 only). Steps 2 to 5 get their own plans; step 2 ends at the owner's look approval.

## Global Constraints

- The mining island shows only with `mining=1` in the URL. Without it, nothing the player sees or the network carries changes: the dock opens the list panel as today.
- The home island's existing tests pass untouched. Engine functions keep their current signatures; the layout is a new last argument with the home layout as default.
- Desktop only: no phone layouts, sizes or targets.
- No sparkle effects. No full-screen post-processing.
- The transition lasts at most 2000 ms, can be skipped by a click or a key, and under `prefers-reduced-motion: reduce` it only fades.
- Player-facing text is Vietnamese and comes from existing data (place names, rule texts) or from this plan; no new chemistry text.
- Every site reads its ground height `y` from the layout (all 0 in this part), so the terrain part changes numbers, not code.
- e2e: ports via `E2E_API_PORT=3131 E2E_WEB_PORT=5283` while 3111/5183 are held; database stays `chemimon_test`; never two gates (or API vitest) at once; never kill another session's servers.
- Commits carry the repo-local identity only.

## Rulings made while planning (copy to the ledger at setup)

- Spec 6.4 says the home scene reads its layout "at 4 places". The code reads it in more: camera (ellipse, content points, target grid), light centre and shadow box, module placement and load order, manifest directory and query key, glow points, probe limits, material directory. Ruling: parameterise only what this part uses (camera, light centre, probe limits). The loader, manifest, glow and material paths are parameterised in the part that ships the first mining file. Home content components (Terrain, Buildings, IslandMonsters, placement, signs, Standins) are not parameterised: the mining island gets its own. Cost if wrong: the next part touches more engine files than planned.
- Spec 6.2 says the four permit mines sit "farther and higher", but its own sketch puts the gold river in the middle and the free copper mine far up. Ruling: the sketch wins. Tested relations: sand and salt are the two sites nearest the pier; the volcano is the farthest. Cost if wrong: layout numbers change.
- Spec 6.1.1 describes a ship leaving the pier. The pier model belongs to step 3. Ruling: in this part the transition is a DOM overlay (fade plus a ship shape crossing the screen). Cost if wrong: the overlay is replaced in step 3.
- No quality ladder on the mining island in this part (fixed pixel ratio 1, shadow map 1024): primitives cost almost nothing. The ladder arrives with the real files. Cost if wrong: none for players, the switch is off.

## Review Focus

1. A trip becomes ready while its mine card is open: the card shows "Nhận" without reopening.
2. The player logs out or another player logs in while on the mining island: the next player starts on the home island.
3. `chemimon.scene` says `mining` in the tab's storage but the URL has no `mining=1`: the home island shows.
4. Both trip slots at the same mine and the same option: two monsters stand side by side, not on one spot.
5. A running trip of a choice place has `optionId: null` (sent before the rules): its monster stands in the first option's yard.
6. The API lists a place the layout file does not have: the scene draws the other sites and does not crash; the HUD trip list still works.

---

### Task 1: Layout file and pure site state

**Files:**
- Create: `apps/web/src/mining/layout.json`, `apps/web/src/mining/layout.ts`, `apps/web/src/mining/state.ts`
- Test: `apps/web/test/miningLayout.test.ts`, `apps/web/test/miningState.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // layout.ts
  export interface Yard { x: number; z: number }                       // offset from the site centre
  export interface Site { x: number; y: number; z: number; r: number; yards: Record<string, Yard> }
  export interface MiningLayout { island: { cx: number; cz: number; rx: number; rz: number }; pier: { x: number; y: number; z: number; r: number }; sites: Record<string, Site> }
  export const MINING_LAYOUT: MiningLayout;
  export const MAIN_YARD = 'main';
  export const STAND_GAP = 2.1;                                        // same spacing as home habitat slots
  export function yardKey(site: Site, optionId: string | null): string // optionId when the site has that yard, else the first yard key
  export function standPoint(site: Site, key: string, index: 0 | 1): { x: number; y: number; z: number } // world space; index 0 left, 1 right, STAND_GAP apart
  // state.ts
  export type SiteState = 'locked' | 'open' | 'running' | 'ready';
  export interface SiteStatus { state: SiteState; readyAt: string | null }
  export function siteStatus(place: { id: string; unlocked: boolean }, trips: readonly ExpeditionView[], now: number): SiteStatus
  export function signText(place: { name: string; permitPrice: number }, status: SiteStatus, now: number): string
  export interface Worker { tripId: string; placeId: string; chemicalId: string; x: number; y: number; z: number }
  export function workers(layout: MiningLayout, trips: readonly ExpeditionView[]): Worker[]
  ```
- Layout values (three.js axes, the start camera looks from +z):
  `island {cx 0, cz 0, rx 30, rz 24}`, `pier {x 0, y 0, z 21, r 3}`, sites (x, z, r; y 0):
  salt (-11, 14, 4.5), sand (11, 14, 4.5), well (-19, 5, 4), gold (3, 6, 4), iron (14, 2, 5), air (-17, -6, 4), copper (-6, -10, 4.5), volcano (7, -13, 6).
  Yards: non-choice sites `main {x 0, z 0.55 r}`; choice sites one yard per option id at `x ∓0.48 r, z 0.5 r` (salt: short, long; iron: red, black; copper: shallow, deep).

- [ ] **Step 1: Write the failing tests**
  `miningLayout.test.ts`:
  - `has one site per shipped place` : site ids equal the place ids of `loadEconomy()` (8).
  - `a choice place has one yard per option, any other place has the main yard`.
  - `site circles do not overlap and lie inside the island ellipse` (16 rim points per site).
  - `sand and salt are the two sites nearest the pier; the volcano is the farthest`.
  - `every stand point lies inside its site, and no two stand points of one site are closer than 2.0`.
  - `yardKey falls back to the first yard` for `null` and for an unknown option id.
  - `every site and the pier have a finite y`.
  `miningState.test.ts`:
  - `siteStatus`: locked when not unlocked; open with no trips; running with the earliest `readyAt` of that place's running trips; ready when any running trip of that place has `readyAt <= now` (even if another still runs); collected trips and other places' trips are ignored.
  - `signText`: locked `"Tháp tách khí · 60 Xu"`; open `"Mỏ sắt"`; running `"Mỏ sắt · 02:05"` (mm:ss, rounded up to the second, never negative); ready `"Mỏ sắt · Nhận"`.
  - `workers`: one per running trip (ready ones included, collected excluded); option `black` stands in yard `black`; `optionId: null` on a choice place stands in the first yard; two trips in one yard take index 0 and 1 in `startedAt` order (ties by id); a third trip in the same yard is impossible (2 slots) but must not throw: it reuses index 1; a trip whose place has no site is skipped.
- [ ] **Step 2: Run** `pnpm --filter @chemimon/web exec vitest run test/miningLayout.test.ts test/miningState.test.ts`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement** the three files. `layout.ts` loads the JSON with `?raw` like `island/layout.ts`.
- [ ] **Step 4: Run** the same command. Expected: PASS.
- [ ] **Step 5: Commit** `feat(mining): layout file and site state for the mining island`.

### Task 2: Engine layer takes a layout

**Files:**
- Modify: `apps/web/src/island/camera.ts`, `apps/web/src/island/IslandControls.tsx`, `apps/web/src/island/c/IslandCScene.tsx` (exports and a `centre` prop only), `apps/web/src/island/E2EProbe.tsx`
- Create: `apps/web/src/mining/frame.ts`
- Test: `apps/web/test/miningFrame.test.ts`; existing `islandCamera.test.ts`, `islandControls.test.tsx`, `islandCScene.test.tsx` unchanged and green

**Interfaces:**
- Produces:
  ```ts
  // camera.ts
  export interface CameraFrame { island: { cx: number; cz: number; rx: number; rz: number }; points: Vector3[] }
  export const HOME_FRAME: CameraFrame;                                 // LAYOUT.island + contentPoints()
  export function clampTargetInto(x, z, out, island = LAYOUT.island)
  export function startView(aspect, fov, avoid = [], frame = HOME_FRAME): View
  export function resizePlan(aspect, fov, avoid, userMoved, frame = HOME_FRAME): ResizePlan
  // IslandControls: new optional prop `frame?: CameraFrame`; new optional prop `focus?: { x: number; z: number; key: number } | null`
  //   (a new key moves the target there, keeping angle; distance = min(current, FOCUS_DISTANCE = 24); sets userMoved)
  // IslandCScene.tsx: export Atmosphere and FillLights; SunLight and FillLights take `centre?: Vector3` (default ISLAND_CENTRE)
  // E2EProbe: optional prop `island` for `limits.island` (default LAYOUT.island)
  // mining/frame.ts
  export function miningFrame(layout: MiningLayout): CameraFrame        // rings: each site (r, height 4 above its y), the pier (r, height 2.5)
  export const MINING_CENTRE: Vector3
  ```
- [ ] **Step 1: Write the failing tests** (`miningFrame.test.ts`): `startView(16/9, 45, [], miningFrame(MINING_LAYOUT))` puts every frame point inside the screen (project with the returned view; NDC within 0.92) and its target inside the mining ellipse; `clampTargetInto` with the mining ellipse clamps a far point onto that ellipse scaled by `targetFraction`; `resizePlan(..., frame)` gives `maxDistance <= CAMERA_LIMITS.maxDistance`; `startView` without a frame equals `startView` with `HOME_FRAME`. Add to `islandControls.test.tsx` only new cases: with `frame`, the first view targets inside that frame's ellipse; a `focus` change moves the target to the point and keeps the polar angle.
- [ ] **Step 2: Run** the new test file. Expected: FAIL (no `mining/frame`, no frame argument).
- [ ] **Step 3: Implement.** The start-view target grid stays relative to `frame.island` centre. Keep every callback of `IslandControls` stable (see the comment in that file about drei reconnecting).
- [ ] **Step 4: Run** `pnpm --filter @chemimon/web exec vitest run test/miningFrame.test.ts test/islandCamera.test.ts test/islandControls.test.tsx test/islandCScene.test.tsx test/islandScene.test.tsx`. Expected: PASS, no existing assertion edited.
- [ ] **Step 5: Commit** `refactor(island): camera, lights and probe take a layout; home stays the default`.

### Task 3: Scene state, URL switch, persistence

**Files:**
- Modify: `apps/web/src/state/ui.ts`
- Create: `apps/web/src/mining/variant.ts`
- Test: `apps/web/test/miningUi.test.ts`

**Interfaces:**
- Produces:
  ```ts
  // variant.ts
  export function miningEnabled(search: string): boolean            // true only for mining=1
  export const SCENE_KEY = 'chemimon.scene';
  export function storedScene(search: string, storage?: Pick<Storage, 'getItem'>): 'home' | 'mining' // 'mining' only when enabled AND stored
  // ui.ts additions
  export type SceneId = 'home' | 'mining';
  type Panel = ... | 'mine';
  interface UiState {
    scene: SceneId;                       // initial: storedScene(window.location.search, sessionStorage)
    mineId: string | null;                // the open mine card
    sailing: SceneId | null;              // destination while the transition runs
    focus: { placeId: string; key: number } | null;
    sail(to: SceneId): void;              // no-op when already there or already sailing; closes any panel
    arrive(): void;                       // scene = sailing, writes/removes SCENE_KEY, keeps `sailing` until landed()
    landed(): void;                       // sailing = null
    openMine(placeId: string): void;      // panel 'mine', mineId
    focusMine(placeId: string): void;     // new key every call
  }
  ```
  `close()` and `closeAll()` clear `mineId`; `closeAll()` (player change) also sets `scene: 'home'`, `sailing: null`, and removes `SCENE_KEY`.
- [ ] **Step 1: Write the failing tests:** each line of the interface above as one test, including Review Focus 2 and 3, storage that throws (private mode) is treated as empty, and `sail('mining')` twice starts one transition.
- [ ] **Step 2: Run** `pnpm --filter @chemimon/web exec vitest run test/miningUi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the file plus `test/hud.test.tsx test/labScreen.test.tsx test/hudPulse.test.tsx`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(mining): scene state, URL switch and scene kept over a reload`.

### Task 4: The mining scene

**Files:**
- Create: `apps/web/src/mining/MiningScene.tsx`, `apps/web/src/mining/Sites.tsx`, `apps/web/src/mining/Workers.tsx`, `apps/web/src/mining/standins.ts`
- Modify: `apps/web/src/lab/LabScreen.tsx` (mount by scene), `apps/web/src/island/Buildings.tsx` (dock click)
- Test: `apps/web/test/miningScene.test.tsx`, additions to `apps/web/test/labScreen.test.tsx`

**Interfaces:**
- Consumes: Tasks 1 to 3; `Sign`, `MonsterModel`, `MonsterFx`, `fxSpecFor`, `MONSTER_ISLAND_SCALE`, `FLOOR_Y`, `useExpeditions`, `useCatalog`, `Atmosphere`, `SunLight`, `FillLights`, `IslandControls`, `E2EProbe`.
- Produces scene node names (the e2e contract):
  `mining-island` (root), `mining-ground`, `sea`, `site-<id>`, `hit-site-<id>`, `sign-site-<id>`, `fog-<id>` (only while locked), `crates-<id>` (only while ready), `pier`, `island-monsters` with children `island-monster-<chemicalId>` (same names as home, so the probe's `monsters()` works).
  `MiningScene({ hudRects }: { hudRects?: () => NdcRect[] })`.
  `standins.ts`: `STANDIN: Record<string, { shape: 'box' | 'cylinder' | 'cone'; h: number; w: number; color: string }>` for the 8 ids, eight different shape, height and colour combinations (flat pale slab for sand, pink-white low box for salt, rust box for iron, dark box for copper, tall thin cylinder for air (tallest building, h 7), short steel cylinder for well, wood-brown low box for gold, yellow-orange cone for volcano (tallest, h 9)); a site missing from the table draws a grey box.
- Behaviour:
  - A click on `hit-site-<id>` (not a drag: same `CLICK_SLOP_PX` rule as buildings) calls `openMine(id)`.
  - The countdown tick (1 s) lives inside the per-site sign component; the scene root and the controls never re-render from it.
  - The site block stands behind the yards (at `z - 0.25 r` from the site centre) so it never hides a worker from the start camera.
  - Workers stand at `y + FLOOR_Y`, face the start camera, use `MONSTER_ISLAND_SCALE`, and get the same effect batch as home. A click on a worker opens its mine card.
  - Fixed pixel ratio 1 via `setDpr(1)` on mount; `LabScreen` passes the home island's own ratio again when home mounts (its `onDpr`).
  - `gl.shadowMap.needsUpdate = true` on mount and whenever the set of `fog-`/`crates-` nodes changes.
  - With `miningEnabled(search)`, the dock building's click calls `sail('mining')` instead of `open('expedition')`. The header button "Khai thác" keeps opening the list panel.
  - `LabScreen`: `scene === 'mining' && miningEnabled(search)` mounts `<MiningScene>` instead of `<IslandView>`; everything else in the screen is unchanged.
- [ ] **Step 1: Write the failing tests** (`miningScene.test.tsx`, test renderer, `MonsterModel` mocked as in `islandScene.test.tsx`, query data set raw):
  - `draws the ground, the sea, the pier and one site per layout site`.
  - `a locked place has fog and no crates; an unlocked one has neither`.
  - `a ready trip puts crates at its site and keeps its monster there`.
  - `a running trip on the black seam stands at standPoint(iron, 'black', 0)`; two trips in one yard stand at index 0 and 1.
  - `clicking a site opens its mine card` (`useUi` panel `mine`, `mineId`), and a drag does not.
  - `a place missing from the layout is not drawn and nothing throws` (Review Focus 6).
  - `the sign node of a running site is named sign-site-<id>`.
  `labScreen.test.tsx` additions: without `mining=1` the dock click opens the `expedition` panel; with it, the click sets `sailing: 'mining'`; with `scene: 'mining'` but no switch the home island mounts (Review Focus 3).
- [ ] **Step 2: Run** `pnpm --filter @chemimon/web exec vitest run test/miningScene.test.tsx test/labScreen.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the same command, then `pnpm --filter @chemimon/web exec vitest run`. Expected: PASS, whole web suite.
- [ ] **Step 5: Commit** `feat(mining): the mining island scene with stand-in sites and working monsters`.

### Task 5: The mine card

**Files:**
- Create: `apps/web/src/mining/MineCard.tsx`, `apps/web/src/expeditions/usePlaceActions.ts`
- Modify: `apps/web/src/expeditions/ExpeditionPanel.tsx` (uses the hook; behaviour and markup unchanged), `apps/web/src/lab/LabScreen.tsx` (`panel === 'mine'`)
- Test: `apps/web/test/mineCard.test.tsx`; `apps/web/test/expeditionPanel.test.tsx` unchanged and green

**Interfaces:**
- Produces:
  ```ts
  // usePlaceActions.ts: the wiring ExpeditionPanel has today, moved without change
  export function usePlaceActions(): {
    places: ExpeditionsResponse['places']; trips: ExpeditionView[]; owned: OwnedMonster[]; catalog: CatalogResponse | undefined;
    ownedLabIds: ReadonlySet<string>; labName(id: string): string; busy: boolean; status: string | null;
    send(placeId: string, chemicalId: string, optionId: string | undefined, onSent?: () => void): void; buy(placeId: string): void;
  }
  // MineCard.tsx
  export function MineCard(): JSX.Element | null   // reads useUi().mineId; null when the place is unknown
  ```
- The card: a modal layer (`useModalLayer`, the same layer classes as the monster detail card), `role="dialog"`, `aria-label` = the place name, test id `mine-card`. Content in order: place name; drops, time and fee line (as in `PlaceCard`); `RuleLine`; the status line (`role="status"`) when there is an error; then by state:
  - locked: button `Mua giấy phép · {permitPrice} Xu`;
  - unlocked: this place's running trips, one row each (`data-testid="mine-trip"`, title `{option label} · {formula}` or `{formula}`, countdown, or the button `Nhận` when ready), then, when fewer than `EXPEDITION_SLOTS` trips run in total, the `TripSetup` block always open; when both slots are busy the line `Cả 2 ô chuyến đang bận.`
  - after a collect: the same result note as `TripList` (`data-testid="trip-result"`).
  The card stays open after a send (the player sees the monster arrive behind it and the new row in it). `Đóng` and Escape close it.
- [ ] **Step 1: Write the failing tests** (`mineCard.test.tsx`): locked place shows the permit button with the price and no trip setup; buying calls `POST /api/expeditions/permits` with the place id; unlocked choice place shows both options and sends `{ placeId, chemicalId, optionId }`; a ready trip shows `Nhận`, and a trip that becomes ready while the card is open switches from countdown to `Nhận` with fake timers (Review Focus 1); both slots busy shows the busy line and no setup; an API error shows the mapped Vietnamese message; unknown `mineId` renders nothing; Escape closes.
- [ ] **Step 2: Run** `pnpm --filter @chemimon/web exec vitest run test/mineCard.test.tsx`. Expected: FAIL.
- [ ] **Step 3: Implement.** Move the wiring first, run `test/expeditionPanel.test.tsx` (PASS, unedited), then build the card.
- [ ] **Step 4: Run** `pnpm --filter @chemimon/web exec vitest run`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(mining): the mine card reuses the trip setup, permits and collecting`.

### Task 6: Sailing, the way home, and the whole loop in the browser

**Files:**
- Create: `apps/web/src/mining/SailOverlay.tsx`, `apps/web/src/mining/mining.css`, `e2e/mining-island.spec.ts`
- Modify: `apps/web/src/lab/LabScreen.tsx` (overlay), `apps/web/src/hud/Hud.tsx` (button `Về đảo`, `data-hud`, only on the mining scene), `apps/web/src/island/Buildings.tsx` (dock sign dot), `apps/web/src/expeditions/TripList.tsx` (row focus on the mining scene), `apps/web/src/mining/MiningScene.tsx` (passes `focus` to the controls), `README.md` (one line on `mining=1`)
- Test: `apps/web/test/sailOverlay.test.tsx`, additions to `apps/web/test/hud.test.tsx`

**Interfaces:**
- `SAIL_OUT_MS = 600`, `SAIL_IN_MS = 600` (total 1200 ms, under the 2000 ms limit). The overlay mounts while `sailing` is set: it darkens for `SAIL_OUT_MS`, calls `arrive()`, clears for `SAIL_IN_MS`, calls `landed()`. A click on it or any key calls `arrive()` then `landed()` at once. Test id `sail-overlay`; the ship shape has class `sail-ship` and is not rendered under reduced motion (`matchMedia('(prefers-reduced-motion: reduce)')`).
- `Về đảo` calls `sail('home')`.
- With the switch on and at least one trip ready, the dock sign reads `{label} •`.
- On the mining scene the title of a HUD trip row is a button that calls `focusMine(placeId)`; on the home scene the row is unchanged.
- [ ] **Step 1: Write the failing unit tests** (fake timers): the overlay calls `arrive` at 600 ms and `landed` at 1200 ms; a click skips to both at once; reduced motion renders no `.sail-ship`; `Về đảo` appears only on the mining scene and starts the sail home; the dock sign has the dot only with the switch on and a ready trip; the trip row title is a button only on the mining scene.
- [ ] **Step 2: Run** them. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `pnpm --filter @chemimon/web exec vitest run`. Expected: PASS.
- [ ] **Step 5: Write `e2e/mining-island.spec.ts`** (fresh player per test, `?e2e=1&mining=1`, clicks through `probe.screenOf('hit-...')`):
  1. `the whole loop`: click the dock, the overlay shows and goes, `mining-island` exists and `island-c` does not; click `hit-site-copper`; in the card choose `option-deep`, pick `c`; `island-monster-c` stands within 0.01 of the deep yard's first stand point; after the scaled time `crates-copper` exists; `Nhận` in the card returns `cuo ×10`; `crates-copper` and the monster are gone; `Về đảo` brings back the home island with its monsters.
  2. `a locked mine is under fog until the permit is bought`: `fog-volcano` exists; buy in the card (100 Xu, coins 200 → 100); the fog node is gone; the gas monsters are disabled in the tray.
  3. `a reload on the mining island stays there; without the switch the home island shows`.
  4. `reduced motion: the trip only fades` (`page.emulateMedia({ reducedMotion: 'reduce' })`): no `.sail-ship`, and the scene still changes.
  5. `a trip row in the HUD moves the camera to its mine`: the camera target ends within 0.5 of the site.
  6. `the home island never asks for a mining file`: no request URL contains `/assets/mining/` on a home load (guards the later parts).
- [ ] **Step 6: Run** `E2E_API_PORT=3131 E2E_WEB_PORT=5283 pnpm exec playwright test -c e2e/playwright.config.ts mining-island`. Expected: 6 passed.
- [ ] **Step 7: Whole gate:** `pnpm test`, `pnpm typecheck`, content validate, then the full e2e run on the moved ports (one job at a time). Record the counts.
- [ ] **Step 8: Commit** `feat(mining): sail to the mining island and back; the loop end to end`.

## After this plan

Final whole-branch review by a fresh reviewer, one fix pass, then a play-test link for the owner. The next plan (B2) is the sample mine: a pipeline spike first (helpers out of the corner script, a height-map base slice, measured triangle counts), then Mỏ sắt in the game for the owner's look approval. Steps 3 to 5 are planned only after that approval.
