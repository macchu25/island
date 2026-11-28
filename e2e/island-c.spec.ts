import { expect, test, type Page, type Request } from '@playwright/test';
import { gameUrl } from './helpers/game';
import { openRoom, roomDialog } from './helpers/rooms';
import { ownEverySpecies } from './ownAll';
import { islandProbe, openIsland, type Probe } from './probe';

// Island C is the default map (no `island` parameter); the classic island only behind `?island=classic`.
// Under software GL the full island with its stand-ins draws about 6 to 14 frames a second, so these tests force
// quality level 0 and wait on conditions, never on fixed sleeps.
async function register(page: Page, tag: string) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const reg = await page.request.post('/api/auth/register', {
    data: { email: `${tag}-${suffix}@example.com`, displayName: `${tag}_${suffix}`.slice(0, 20), password: 'password123' },
  });
  expect(reg.status()).toBe(201);
}

async function pointAt(page: Page, node: string, lift = 0) {
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const p = await islandProbe(page, (pr: Probe, a: { node: string; lift: number }) => pr.screenOf(a.node, a.lift), { node, lift });
  expect(p, `${node} is in the scene`).not.toBeNull();
  return { x: box.x + p!.x, y: box.y + p!.y };
}

/** Collects every request of the page, to check that none leaves the origin. */
function recordRequests(page: Page) {
  const requests: string[] = [];
  page.on('request', (r: Request) => requests.push(r.url()));
  return {
    requests,
    offOrigin: () => {
      const origin = new URL(page.url()).origin;
      return requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'));
    },
  };
}

/**
 * The default page (no `island` parameter) at quality level 0, with the probe: waits until `count` monsters stand on
 * the island on their .glb and island C has every file and its stand-ins (the last base and scatter copies exist).
 */
async function openDefault(page: Page, count: number) {
  await page.goto(gameUrl('e2e=1&quality=0', null));
  await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
  const nodes = ['island-c', 'standins', 'standin-base-3', 'standin-scatter-3', 'standin-place-extractor'];
  await expect
    .poll(
      () =>
        page.evaluate((names) => {
          const p = (window as unknown as { __island?: Probe }).__island;
          return p ? { n: p.monsters().length, glb: p.gltfMonsters(), loading: p.loading(), standins: names.every((x) => p.hasNode(x)) } : null;
        }, nodes),
      { timeout: 90_000, intervals: [250, 500, 1_000] },
    )
    .toEqual({ n: count, glb: count, loading: false, standins: true });
  await page.waitForLoadState('networkidle');
  // Frames run again after the load (shader compile and the environment bake are done).
  await expect.poll(() => framesOver(page, 3), { timeout: 30_000 }).toBeGreaterThan(0);
}

/** Frames the island draws over `ticks` animation frames of the page. */
async function framesOver(page: Page, ticks: number) {
  const before = await islandProbe(page, (pr: Probe) => pr.frames());
  await page.evaluate((n) => new Promise<void>((done) => {
    let left = n;
    const step = () => (--left <= 0 ? done() : requestAnimationFrame(step));
    requestAnimationFrame(step);
  }), ticks);
  return (await islandProbe(page, (pr: Probe) => pr.frames())) - before;
}

const camera = (page: Page) => islandProbe(page, (pr: Probe) => pr.camera());

/** Waits until the camera holds still (damping done): two reads 300 ms apart within 0.005. */
async function stillCamera(page: Page) {
  let last = await camera(page);
  await expect
    .poll(async () => {
      const now = await camera(page);
      const moved = Math.hypot(now.target.x - last.target.x, now.target.z - last.target.z) + Math.abs(now.distance - last.distance);
      last = now;
      return moved;
    }, { timeout: 20_000, intervals: [300] })
    .toBeLessThan(0.005);
  return last;
}

/** While the room is open the island draws nothing; after it closes it draws again and the camera is where it was. */
async function expectPausedBehind(page: Page, open: () => Promise<void>, close: () => Promise<void>, label: string) {
  const before = await stillCamera(page);
  expect(await framesOver(page, 10), `${label}: the island draws while no room is open`).toBeGreaterThan(0);
  await open();
  // The pause lands within a frame of the room opening.
  await framesOver(page, 2);
  expect(await framesOver(page, 30), `${label}: frames drawn behind the open room`).toBe(0);
  await close();
  await expect.poll(() => framesOver(page, 5), { timeout: 20_000, message: `${label}: draws again after the room closes` }).toBeGreaterThan(0);
  const after = await camera(page);
  expect(after.distance, `${label}: camera distance after the room`).toBeCloseTo(before.distance, 2);
  expect(after.target.x, `${label}: camera target x after the room`).toBeCloseTo(before.target.x, 2);
  expect(after.target.z, `${label}: camera target z after the room`).toBeCloseTo(before.target.z, 2);
}

test('island C is the default map: buildings open their dialogs, monsters stand on the metal floor', async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rec = recordRequests(page);
  const responses = new Map<string, number>();
  page.on('response', (r) => responses.set(new URL(r.url()).pathname, r.status()));

  await register(page, 'islandc');
  expect(await ownEverySpecies(page)).toBe(46);
  await openDefault(page, 46);
  expect(new URL(page.url()).searchParams.has('island'), 'no island parameter').toBe(false);
  expect(await islandProbe(page, (pr: Probe) => pr.hasNode('building-breeding'))).toBe(true);

  const breeding = await pointAt(page, 'building-breeding', 1.5);
  await page.mouse.click(breeding.x, breeding.y);
  const room = page.getByRole('dialog', { name: 'Phòng lai tạo' });
  await expect(room).toBeVisible();
  await room.getByRole('button', { name: 'Đóng' }).click();
  await expect(room).toHaveCount(0);

  const market = await pointAt(page, 'building-market', 1.5);
  await page.mouse.click(market.x, market.y);
  const marketDialog = page.getByRole('dialog', { name: 'Chợ' });
  await expect(marketDialog).toBeVisible();
  await marketDialog.getByRole('button', { name: 'Đóng' }).click();
  await expect(marketDialog).toHaveCount(0);

  // Sodium lives in the metal habitat; its monster stands on the habitat floor.
  const na = await islandProbe(page, (pr: Probe) => pr.worldOf('island-monster-na'));
  expect(na, 'sodium monster is on the island').not.toBeNull();
  expect(Math.abs(na!.y - 0.025)).toBeLessThan(0.001);

  // Every request stays on the test server; the island C files all came back 200.
  expect(rec.offOrigin()).toEqual([]);
  for (const f of ['manifest.json', 'base.glb', 'breeding.glb', 'metal.glb', 'scatter.glb']) expect(responses.get(`/assets/island-c/${f}`), f).toBe(200);

  expect(errors, 'uncaught page errors').toEqual([]);
});

test('island C pauses behind a room (from the header and from a building); three drags in a row each move the camera', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rec = recordRequests(page);
  await register(page, 'islandcp');
  await page.setViewportSize({ width: 1280, height: 720 });
  await openDefault(page, 6); // the starter kit: 6 species

  await expectPausedBehind(
    page,
    async () => void (await openRoom(page, 'market')),
    async () => {
      await roomDialog(page, 'market').getByRole('button', { name: 'Đóng' }).click();
      await expect(roomDialog(page, 'market')).toHaveCount(0);
    },
    'header',
  );

  const breeding = await pointAt(page, 'building-breeding', 1.5);
  await expectPausedBehind(
    page,
    async () => {
      await page.mouse.click(breeding.x, breeding.y);
      await expect(roomDialog(page, 'breeding')).toBeVisible();
    },
    async () => {
      await roomDialog(page, 'breeding').getByRole('button', { name: 'Đóng' }).click();
      await expect(roomDialog(page, 'breeding')).toHaveCount(0);
    },
    'building',
  );

  // Three drags in a row on open ground between the HUD pieces: each one moves the camera target.
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const from = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.62 };
  const moves = [[-160, 0], [0, -90], [140, 60]] as const;
  for (const [i, [dx, dy]] of moves.entries()) {
    const before = await camera(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => {
        const now = await camera(page);
        return Math.hypot(now.target.x - before.target.x, now.target.z - before.target.z);
      }, { timeout: 20_000, message: `drag ${i + 1} moves the camera` })
      .toBeGreaterThan(0.5);
    await stillCamera(page);
  }

  expect(rec.offOrigin(), 'requests that left the origin').toEqual([]);
  expect(errors, 'uncaught page errors').toEqual([]);
});

test('classic island (island=classic): no request under /assets/island-c/', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const rec = recordRequests(page);
  await register(page, 'islandk');
  expect(await ownEverySpecies(page)).toBe(46);
  await openIsland(page, 46, false, '&island=classic');
  expect(await islandProbe(page, (pr: Probe) => pr.hasNode('building-breeding'))).toBe(true);
  expect(await islandProbe(page, (pr: Probe) => pr.hasNode('island-c'))).toBe(false);
  expect(rec.requests.filter((u) => u.includes('/assets/island-c/'))).toEqual([]);
  expect(errors, 'uncaught page errors').toEqual([]);
});
