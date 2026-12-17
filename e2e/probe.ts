import { expect, type Page } from '@playwright/test';
import { GATE_ISLAND, gameUrl } from './helpers/game';

/** Mirror of IslandProbe in apps/web/src/island/E2EProbe.tsx (the e2e project cannot import web sources). */
export interface Probe {
  monsters(): string[];
  gltfMonsters(): number;
  loading(): boolean;
  hasNode(name: string): boolean;
  nodeVisible(name: string): boolean;
  nodeRotation(name: string): number[] | null;
  screenOf(name: string, lift?: number): { x: number; y: number } | null;
  worldOf(name: string): { x: number; y: number; z: number } | null;
  camera(): { target: { x: number; y: number; z: number }; distance: number; maxDistance: number };
  frames(): number;
  renderStats(): { triangles: number; calls: number };
  memory(): { geometries: number; textures: number };
  rerender(): void;
  level(): number | null;
  forceMineFlags(id: string, flags: string[] | null): void;
  mineFlags(id: string): string[];
  limits: { island: { cx: number; cz: number; rx: number; rz: number }; targetFraction: number; maxDistance: number; monsterScale: number };
}

/** Runs `fn` in the page against window.__island (present only on pages opened with `?e2e`). */
export async function islandProbe<R, A = undefined>(page: Page, fn: (probe: Probe, arg: A) => R, arg?: A): Promise<R> {
  return page.evaluate(
    ({ src, a }) => {
      const probe = (window as unknown as { __island?: Probe }).__island;
      if (!probe) throw new Error('island probe missing: open the page with ?e2e');
      return (new Function('probe', 'arg', `return (${src})(probe, arg);`) as (p: Probe, x: unknown) => R)(probe, a);
    },
    { src: fn.toString(), a: arg as unknown },
  ) as Promise<R>;
}

/** Monsters a new player sees on the home island: the six starters without the gases H2, O2 and N2 (Cloud Hill shows none). */
export const STARTERS_ON_ISLAND = 3;
/** Monsters on the home island of a player who owns all 46 species: the same three are not there. */
export const SPECIES_ON_ISLAND = 43;

/**
 * Opens (or reloads) the island with the probe enabled and waits until it is really ready: `count` monsters stand
 * on the island, every one renders its .glb, and no model file is still loading. The page is the gate's island
 * (GATE_ISLAND) unless `query` names an `island` or `island` is passed (null: the product default, island C).
 */
export async function openIsland(page: Page, count: number, reload = false, query = '', island: Parameters<typeof gameUrl>[1] = GATE_ISLAND) {
  if (reload) await page.reload();
  else await page.goto(gameUrl(`e2e=1${query}`, island));
  await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const p = (window as unknown as { __island?: Probe }).__island;
          return p ? { n: p.monsters().length, glb: p.gltfMonsters(), loading: p.loading() } : null;
        }),
      { timeout: 60_000, intervals: [250, 500, 1_000] },
    )
    .toEqual({ n: count, glb: count, loading: false });
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1_000); // shader compile and the environment bake
}

/**
 * Brings a scene node onto the screen the way a player does: the wheel, over the canvas centre, takes the camera out
 * until the node (raised by `lift`) projects onto the canvas and no HUD panel covers that point (the canvas is the
 * element there, as hud.spec.ts's hitAt checks). If it is still covered at the zoom-out limit (a HUD panel over the
 * left of the screen, where the dock lands), a drag from the canvas centre pans it towards the middle. The home
 * island's start view shows only the plots of its layout's `start` list (the town and the nearest habitats); the
 * dock, the workshop and the far habitats (gas, quarry, halogen) need this first. A node already in view costs nothing.
 */
export async function bringIntoView(page: Page, node: string, lift = 0) {
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const at = () => islandProbe(page, (pr: Probe, a: { node: string; lift: number }) => pr.screenOf(a.node, a.lift), { node, lift });
  const clear = async () => {
    const p = await at();
    if (!p || p.x < 8 || p.y < 8 || p.x > box.width - 8 || p.y > box.height - 8) return false;
    return page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName === 'CANVAS', { x: box.x + p.x, y: box.y + p.y });
  };
  let moved = false;
  for (let i = 0; i < 12 && !(await clear()); i++) {
    moved = true;
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(300);
  }
  if (moved) await page.waitForTimeout(1_200); // damping settles
  for (let i = 0; i < 2 && !(await clear()); i++) {
    const p = await at();
    if (!p) break;
    // The ground follows the cursor: a drag by (centre - node) brings the node to the centre.
    await page.mouse.move(centre.x, centre.y);
    await page.mouse.down();
    await page.mouse.move(centre.x + (centre.x - (box.x + p.x)) * 0.8, centre.y + (centre.y - (box.y + p.y)) * 0.8, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(1_500); // the drag's glide dies out
  }
  expect(await clear(), `${node} is on screen and not under the HUD`).toBe(true);
}
