import { expect, test, type Page } from '@playwright/test';
import { gameUrl } from './helpers/game';
import { DESKTOP, shotTimeouts } from './helpers/rooms';
import { bringIntoView, islandProbe, openIsland, STARTERS_ON_ISLAND, type Probe } from './probe';

/**
 * The mining island behind the `mining=1` switch (docs/specs/2026-12-04-mining-island-design.md, section 6, step 1):
 * the dock sails to a separate 3D island of stand-in mines, where the whole trip loop runs. Each test has a fresh
 * player (6 starter species x 4, 200 Xu). EXPEDITION_TIME_SCALE is 0.002, so an 1800 s trip is back after 3.6 s.
 * Site positions come from apps/web/src/mining/layout.json (the e2e project cannot import web sources).
 */
shotTimeouts();

const STARTERS = STARTERS_ON_ISLAND;
const MINE_IDS = ['sand', 'salt', 'iron', 'copper', 'air', 'well', 'gold', 'volcano'];
// Site positions of apps/web/src/mining/layout.json: its base numbers times its scale (1.5).
const COPPER = { x: -9, z: -15, r: 4.5 };
const IRON = { x: 21, z: 3 };
const STAND_GAP = 2.1;
/** apps/web/src/island/IslandControls.tsx: a zooming focus comes no farther than this. */
const FOCUS_DISTANCE = 24;
/** First standing spot of the copper mine's `deep` yard (the second option: +0.48 r, 0.5 r from the centre). */
const DEEP_SPOT = { x: COPPER.x + 0.48 * COPPER.r - STAND_GAP / 2, z: COPPER.z + 0.5 * COPPER.r };

const coinsOf = (page: Page) => page.getByRole('banner').getByLabel('Số Xu');
const has = (page: Page, node: string) => islandProbe(page, (pr: Probe, n: string) => pr.hasNode(n), node);
const sent = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/api/expeditions') && r.request().method() === 'POST');
const collected = (page: Page) => page.waitForResponse((r) => /\/api\/expeditions\/[^/]+\/collect$/.test(r.url()) && r.request().method() === 'POST');

async function register(page: Page, prefix: string) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const reg = await page.request.post('/api/auth/register', {
    data: { email: `${prefix}-${suffix}@example.com`, displayName: `${prefix}_${suffix}`.slice(0, 20), password: 'password123' },
  });
  expect(reg.status()).toBe(201);
  await page.setViewportSize({ width: DESKTOP.width, height: DESKTOP.height });
}

/** A click on a scene node, at its position raised by `lift`. */
/**
 * Clicks a node. The home island's dock is on its west shore, outside the home start view: it is first brought into
 * view (a dock already in view costs nothing). Mining sites are clicked where they are, as before.
 */
async function clickNode(page: Page, node: string, lift = 0.6) {
  if (node === 'hit-dock') await bringIntoView(page, node, lift);
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const p = await islandProbe(page, (pr: Probe, a: { node: string; lift: number }) => pr.screenOf(a.node, a.lift), { node, lift });
  expect(p, node).not.toBeNull();
  await page.mouse.click(box.x + p!.x, box.y + p!.y);
}

/** From the home island: click the dock, wait until the mining island is the scene and the transition is over. */
async function sail(page: Page) {
  await clickNode(page, 'hit-dock');
  await expect.poll(() => has(page, 'mining-island'), { timeout: 15_000 }).toBe(true);
  await expect(page.getByTestId('sail-overlay')).toHaveCount(0);
  // The camera's first view of the mining island is in place one frame after the scene mounts.
  await expect.poll(() => has(page, 'hit-site-copper')).toBe(true);
  await page.waitForTimeout(500);
}

/**
 * The start view shows the near half of the island (a mine keeps its size on screen). What a player does to reach a
 * far mine: the wheel takes the camera out to its limit, a drag down brings the far half to the middle.
 */
async function wholeIsland(page: Page) {
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(600);
  await page.mouse.down();
  await page.mouse.move(cx, cy + 140, { steps: 8 });
  await page.mouse.up();
  // The drag leaves the camera gliding (damping): wait until it rests, or the glide moves the next camera focus.
  let last = '';
  await expect
    .poll(async () => {
      const t = (await islandProbe(page, (pr: Probe) => pr.camera())).target;
      const now = `${t.x.toFixed(1)} ${t.z.toFixed(1)}`; // the glide dies out; a tenth of a unit is rest
      const still = now === last;
      last = now;
      return still;
    }, { timeout: 20_000, intervals: [500] })
    .toBe(true);
}

test('the whole loop: sail out, send a monster to the deep copper tunnel, see it work, collect, sail home', async ({ page }) => {
  await register(page, 'mloop');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await wholeIsland(page);
  expect(await has(page, 'building-dock')).toBe(false);
  expect(await islandProbe(page, (pr: Probe) => pr.monsters())).toEqual([]);

  await clickNode(page, 'hit-site-copper');
  const card = page.getByTestId('mine-card');
  await expect(card).toBeVisible();
  await expect(card.getByRole('heading', { name: 'Mỏ đồng' })).toBeVisible();
  await expect(card.getByTestId('rule-copper')).toContainText('Chọn hầm nông hoặc hầm sâu.');
  await card.getByTestId('option-deep').click();
  await expect(card.getByTestId('trip-summary')).toContainText('10×CuO · 30 phút · phí 25 Xu');
  const post = sent(page);
  await card.getByTestId('pick-c').click();
  expect((await post).status()).toBe(201);
  await expect(coinsOf(page)).toHaveText('175 Xu');

  // The card stays open; the monster stands in the deep tunnel's yard.
  await expect(card.getByTestId('mine-trip')).toContainText('Hầm sâu · C');
  await expect.poll(() => islandProbe(page, (pr: Probe) => pr.monsters())).toEqual(['c']);
  const at = (await islandProbe(page, (pr: Probe) => pr.worldOf('island-monster-c')))!;
  expect(Math.abs(at.x - DEEP_SPOT.x)).toBeLessThan(0.01);
  expect(Math.abs(at.z - DEEP_SPOT.z)).toBeLessThan(0.01);

  // Back after 3.6 s: crates at the mine, "Nhận" in the card.
  await expect.poll(() => has(page, 'crates-copper'), { timeout: 15_000 }).toBe(true);
  const got = collected(page);
  await card.getByTestId('mine-trip').getByRole('button', { name: 'Nhận' }).click();
  const body = (await (await got).json()) as { products: { chemicalId: string; count: number }[] };
  expect(body.products).toEqual([{ chemicalId: 'cuo', count: 10 }]);
  await expect(card.getByTestId('trip-result')).toContainText('+10 CuO');
  await expect.poll(() => has(page, 'crates-copper')).toBe(false);
  expect(await islandProbe(page, (pr: Probe) => pr.monsters())).toEqual([]);

  await card.getByRole('button', { name: 'Đóng' }).click();
  await page.getByRole('button', { name: 'Về đảo' }).click();
  await expect.poll(() => has(page, 'building-dock'), { timeout: 15_000 }).toBe(true);
  expect(await has(page, 'mining-island')).toBe(false);
  // The home island's monsters are back: the 6 starters and the new CuO.
  await expect.poll(async () => (await islandProbe(page, (pr: Probe) => pr.monsters())).length, { timeout: 30_000 }).toBe(STARTERS + 1);
});

test('a locked mine is under fog until its permit is bought', async ({ page }) => {
  await register(page, 'mfog');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await wholeIsland(page);
  expect(await has(page, 'fog-volcano')).toBe(true);
  expect(await has(page, 'fog-sand')).toBe(false);
  await clickNode(page, 'hit-site-volcano', 1.5);
  const card = page.getByTestId('mine-card');
  await expect(card.getByRole('heading', { name: 'Miệng núi lửa' })).toBeVisible();
  await card.getByRole('button', { name: 'Mua giấy phép · 100 Xu' }).click();
  await expect(coinsOf(page)).toHaveText('100 Xu');
  await expect.poll(() => has(page, 'fog-volcano')).toBe(false);
  // The gate shows in the tray: gas monsters are refused with the mine's own rule text.
  await expect(card.getByTestId('pick-h2')).toBeDisabled();
  await expect(card.getByTestId('pick-h2')).toContainText('Chỉ quái thể rắn được vào.');
  await expect(card.getByTestId('pick-c')).toBeEnabled();
});

test('a reload on the mining island stays there; opened without the switch, the home island shows', async ({ page }) => {
  await register(page, 'mload');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __island?: Probe }).__island?.hasNode('mining-island') ?? false), { timeout: 30_000 }).toBe(true);
  await expect(page.getByRole('button', { name: 'Về đảo' })).toBeVisible();
  // Same tab, same stored scene, no switch in the URL: the home island.
  await openIsland(page, STARTERS);
  expect(await has(page, 'mining-island')).toBe(false);
  await expect(page.getByRole('button', { name: 'Về đảo' })).toHaveCount(0);
});

test('with reduced motion the trip only fades: no ship is drawn', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await register(page, 'mcalm');
  await openIsland(page, STARTERS, false, '&mining=1');
  await clickNode(page, 'hit-dock');
  const overlay = page.getByTestId('sail-overlay');
  await expect(overlay).toHaveAttribute('data-motion', 'reduced');
  await expect(overlay.locator('.sail-ship')).toHaveCount(0);
  await expect.poll(() => has(page, 'mining-island'), { timeout: 15_000 }).toBe(true);
  await expect(overlay).toHaveCount(0);
});

test('with motion allowed a ship crosses the screen, and a click skips the trip', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await register(page, 'mship');
  await openIsland(page, STARTERS, false, '&mining=1');
  await clickNode(page, 'hit-dock');
  const overlay = page.getByTestId('sail-overlay');
  await expect(overlay.locator('.sail-ship')).toHaveCount(1);
  await overlay.click();
  await expect(overlay).toHaveCount(0);
  expect(await has(page, 'mining-island')).toBe(true);
});

test('a trip row in the HUD moves the camera to its mine', async ({ page }) => {
  await register(page, 'mfocus');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await wholeIsland(page);
  await clickNode(page, 'hit-site-copper');
  const card = page.getByTestId('mine-card');
  const post = sent(page);
  await card.getByTestId('pick-c').click();
  expect((await post).status()).toBe(201);
  await card.getByRole('button', { name: 'Đóng' }).click();
  const fromCopper = async () => {
    const t = (await islandProbe(page, (pr: Probe) => pr.camera())).target;
    return Math.hypot(t.x - COPPER.x, t.z - COPPER.z);
  };
  const distance = async () => (await islandProbe(page, (pr: Probe) => pr.camera())).distance;
  // Opening a mine only pans the camera to it: the zoom the player had stays.
  expect(await fromCopper()).toBeLessThan(0.5);
  expect(await distance()).toBeGreaterThan(FOCUS_DISTANCE + 1);
  // Look at another mine (Sông đãi vàng, about 27 units away), then use the row: the camera goes back and comes close.
  await clickNode(page, 'hit-site-gold');
  await expect(card.getByRole('heading', { name: 'Sông đãi vàng' })).toBeVisible();
  await card.getByRole('button', { name: 'Đóng' }).click();
  await expect.poll(fromCopper).toBeGreaterThan(15);
  await page.getByRole('button', { name: /Mỏ đồng · Hầm nông · C: tới mỏ/ }).click();
  await expect.poll(fromCopper).toBeLessThan(0.5);
  expect(await distance()).toBeLessThanOrEqual(FOCUS_DISTANCE + 0.01);
});

test('in a low window (1280x480) the whole mine card stays on screen and its last monster can be reached', async ({ page }) => {
  await register(page, 'mlow');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await clickNode(page, 'hit-site-iron');
  const card = page.getByTestId('mine-card');
  await expect(card).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 480 });
  const box = (await card.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(480);
  // The last tile of the tray scrolls fully into view inside the card.
  const last = card.locator('[data-testid^="pick-"]').last();
  await last.scrollIntoViewIfNeeded();
  const tile = (await last.boundingBox())!;
  expect(tile.y + tile.height).toBeLessThanOrEqual(480);
});

test('all eight mines load their models and the iron yard accepts a trip', async ({ page }) => {
  await register(page, 'mmodel');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await expect.poll(() => has(page, 'model-iron'), { timeout: 30_000 }).toBe(true);
  expect(await has(page, 'shape-iron')).toBe(false);
  expect(await has(page, 'floor-iron')).toBe(false);
  expect(await has(page, 'cart-run')).toBe(true);
  for (const id of MINE_IDS) {
    await expect.poll(() => has(page, 'model-' + id)).toBe(true);
    expect(await has(page, 'shape-' + id)).toBe(false);
  }
  // The mine still takes the click and the trip: a monster stands at the black seam's yard.
  await clickNode(page, 'hit-site-iron', 1.2);
  const card = page.getByTestId('mine-card');
  await card.getByTestId('option-black').click();
  const post = sent(page);
  await card.getByTestId('pick-c').click();
  expect((await post).status()).toBe(201);
  await expect.poll(() => islandProbe(page, (pr: Probe) => pr.monsters())).toEqual(['c']);
  const at = (await islandProbe(page, (pr: Probe) => pr.worldOf('island-monster-c')))!;
  expect(at.x).toBeGreaterThan(IRON.x);
});

test('when the mining manifest cannot be fetched, all eight mines are stand-ins and a card still opens', async ({ page }) => {
  await page.route('**/assets/mining/manifest.json', (r) => r.abort());
  await register(page, 'mnomodel');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  for (const id of MINE_IDS) expect(await has(page, `shape-${id}`), id).toBe(true);
  expect(await has(page, 'model-iron')).toBe(false);
  await clickNode(page, 'hit-site-iron');
  await expect(page.getByTestId('mine-card').getByRole('heading', { name: 'Mỏ sắt' })).toBeVisible();
});

test('ten trips between the islands keep the GPU memory level', async ({ page }) => {
  test.setTimeout(480_000);
  await register(page, 'mswap');
  // Island C as the home island: the two scenes then share slot textures.
  await openIsland(page, STARTERS, false, '&mining=1', 'c');
  const raw = () => islandProbe(page, (pr: Probe) => ({ ...pr.memory(), frame: pr.frames() }));
  // Textures count as they are at the call. Geometries count once their number has stayed the same for 10 drawn
  // frames: the lanterns' glow is first drawn a few frames after the rest of the home island, and on a busy machine a
  // few frames outlast any fixed wait (a base line one too low, then read as a leak).
  const memory = async () => {
    const first = await raw();
    let since = first;
    await expect
      .poll(
        async () => {
          const now = await raw();
          if (now.geometries !== since.geometries) since = now;
          return now.frame - since.frame;
        },
        { timeout: 60_000, intervals: [250] },
      )
      .toBeGreaterThanOrEqual(10);
    return { geometries: since.geometries, textures: first.textures };
  };
  // The click skips the trip. On a slow run the trip is over before the click lands: then there is nothing to skip.
  const skip = () => page.getByTestId('sail-overlay').click({ timeout: 2_000 }).catch(() => {});
  // A leak is growth that stays. The mining island asks for the full texture set and the home island for its own,
  // so after a swap the other set's textures are still being dropped (one per frame): a reading is polled down to
  // its base line, which a leak never reaches.
  const atMost = async (base: { geometries: number; textures: number }) => {
    await expect.poll(async () => (await raw()).textures, { timeout: 30_000 }).toBeLessThanOrEqual(base.textures);
    expect((await memory()).geometries).toBeLessThanOrEqual(base.geometries);
  };
  const out = async () => {
    await clickNode(page, 'hit-dock');
    await skip();
    // The mines are drawn once the terrain is: under the software renderer a late swap can take long.
    await expect.poll(() => has(page, 'model-iron'), { timeout: 60_000 }).toBe(true);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1_500);
  };
  const home = async () => {
    await page.getByRole('button', { name: 'Về đảo' }).click();
    await skip();
    await expect.poll(async () => (await islandProbe(page, (pr: Probe) => pr.monsters())).length, { timeout: 60_000 }).toBe(STARTERS);
    await expect.poll(() => islandProbe(page, (pr: Probe) => pr.loading()), { timeout: 60_000 }).toBe(false);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1_500);
  };
  await out();
  await home(); // swap 2: the first time every file of both islands has been on the GPU
  await out();
  const mining3 = await memory();
  await home();
  const home4 = await memory();
  for (let i = 0; i < 3; i++) {
    await out();
    await home();
  }
  await atMost(home4); // after swap 10
  await out();
  await atMost(mining3);
});

test('a reload on the mining island, with island C as the home island: Mỏ sắt is its model and gets the full texture set', async ({ page }) => {
  await register(page, 'mtex');
  await openIsland(page, STARTERS, false, '&mining=1', 'c');
  await clickNode(page, 'hit-dock');
  await expect.poll(() => has(page, 'model-iron'), { timeout: 30_000 }).toBe(true);
  // No home island is mounted after the reload: the mining scene itself must ask for the textures of its model.
  const answered: string[] = [];
  page.on('response', (r) => {
    if (r.ok() && r.url().includes('/assets/island-c/materials/')) answered.push(new URL(r.url()).pathname.split('/').pop()!);
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __island?: Probe }).__island?.hasNode('model-iron') ?? false), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => answered, { timeout: 30_000 }).toEqual(expect.arrayContaining(['rock.webp', 'rock_n.webp', 'timber.webp', 'timber_n.webp']));
  expect(answered.filter((f) => f.includes('@512'))).toEqual([]);
});

test('the island stands on its terrain: ground, plants, river and pier are drawn, and the camera looks at the raised ground', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await register(page, 'mland');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  await expect.poll(() => has(page, 'mining-terrain'), { timeout: 30_000 }).toBe(true);
  await expect.poll(() => has(page, 'mining-scatter'), { timeout: 30_000 }).toBe(true);
  for (const name of ['terrain', 'river', 'pier']) expect(await has(page, name), name).toBe(true);
  // Nothing of the failure state: no flat ground, no plinth, no stand-in floor disc.
  for (const name of ['mining-ground', 'plank-pier', 'plinth-volcano', 'floor-sand']) expect(await has(page, name), name).toBe(false);
  // Miệng núi lửa stands 4.6 above the sea: opening it puts the camera's target on that ground, not at height 0.
  await wholeIsland(page);
  await clickNode(page, 'hit-site-volcano', 1.5);
  await expect(page.getByTestId('mine-card')).toBeVisible();
  const target = (await islandProbe(page, (pr: Probe) => pr.camera())).target;
  expect(target.y).toBeGreaterThan(4);
  // A ground shader that does not compile would fall back without a failing test: its error is caught here.
  expect(errors.filter((e) => /WebGLProgram|shader|GLSL/i.test(e))).toEqual([]);
});

test.describe('on a dense screen (device pixel ratio 2)', () => {
  test.use({ deviceScaleFactor: 2 });

  test('the mining island is drawn at its quality level\'s pixel ratio, not at a fixed 1', async ({ page }) => {
    await register(page, 'msharp');
    await page.setViewportSize({ width: 800, height: 450 }); // software GL draws 1.75 x 1.75 the pixels
    await openIsland(page, STARTERS, false, '&mining=1&quality=4');
    await sail(page);
    // Sample once the whole scene has loaded and at least one more frame was drawn.
    await expect.poll(() => islandProbe(page, (pr: Probe, mines: string[]) =>
      !pr.loading() && mines.every(id => pr.hasNode('model-' + id)), MINE_IDS), { timeout: 30_000 }).toBe(true);
    const frame = await islandProbe(page, (pr: Probe) => pr.frames());
    await expect.poll(() => islandProbe(page, (pr: Probe) => pr.frames())).toBeGreaterThan(frame);
    const stats = await islandProbe(page, (pr: Probe) => pr.renderStats());
    expect(stats.triangles).toBeGreaterThan(0);
    expect(stats.triangles).toBeLessThanOrEqual(300_000);
    expect(stats.calls).toBeLessThanOrEqual(120);
    console.log('Mining quality 4', stats);
    const ratio = () => page.getByTestId('island').locator('canvas').evaluate((c: HTMLCanvasElement) => c.width / c.clientWidth);
    await expect.poll(ratio, { timeout: 20_000 }).toBeCloseTo(1.75, 2);
    expect(await islandProbe(page, (pr: Probe) => pr.level())).toBe(4);
    // Opened on the mining island itself (no home island before it set a ratio), at another level: its own ratio.
    await page.goto(gameUrl('e2e=1&mining=1&quality=2'));
    await expect.poll(() => page.evaluate(() => (window as unknown as { __island?: Probe }).__island?.hasNode('mining-island') ?? false), { timeout: 30_000 }).toBe(true);
    await expect.poll(ratio, { timeout: 20_000 }).toBeCloseTo(1.25, 2);
    expect(await islandProbe(page, (pr: Probe) => pr.level())).toBe(2);
  });
});

test('the home island never asks for a mining file, with or without the switch', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/assets/mining/')) asked.push(r.url());
  });
  await register(page, 'mload2');
  await openIsland(page, STARTERS);
  await page.goto(gameUrl('e2e=1&mining=1'));
  await expect(coinsOf(page)).toHaveText('200 Xu');
  await page.waitForLoadState('networkidle');
  expect(asked).toEqual([]);
});

test('salt pans dry until collection, frost follows the owned lab and the reduced-motion rotor rests', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await register(page, 'mpans');
  await openIsland(page, STARTERS, false, '&mining=1');
  await sail(page);
  const visible = (node: string) => islandProbe(page, (pr: Probe, name: string) => pr.nodeVisible(name), node);
  await expect.poll(() => visible('long-wet')).toBe(true);
  const rotor = () => islandProbe(page, (pr: Probe) => pr.nodeRotation('rotor'));
  const initial = await rotor();
  expect(initial).not.toBeNull();
  await clickNode(page, 'hit-site-salt');
  const card = page.getByTestId('mine-card');
  await card.getByTestId('option-long').click();
  await card.getByTestId('pick-c').click();
  await expect.poll(() => visible('long-dry')).toBe(true);
  expect(await visible('long-wet')).toBe(false);
  await expect.poll(() => has(page, 'crates-salt'), { timeout: 30_000 }).toBe(true);
  expect(await visible('long-dry')).toBe(true);
  await card.getByTestId('mine-trip').getByRole('button', { name: 'Nhận' }).click();
  await expect.poll(() => visible('long-wet')).toBe(true);
  expect(await visible('long-dry')).toBe(false);
  expect(await rotor()).toEqual(initial);
  expect(await visible('frost')).toBe(false);
  await islandProbe(page, (pr: Probe) => pr.forceMineFlags('air', ['lab']));
  await expect.poll(() => visible('frost')).toBe(true);
});
