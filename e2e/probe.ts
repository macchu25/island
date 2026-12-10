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
