import { expect, test, type Page, type Request } from '@playwright/test';
import { ownEverySpecies } from './ownAll';
import { islandProbe, openIsland, type Probe } from './probe';

// Island C behind the switch (`?island=c`), and the classic island untouched without it.
async function register(page: Page, tag: string) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const reg = await page.request.post('/api/auth/register', {
    data: { email: `${tag}-${suffix}@example.com`, displayName: `${tag}_${suffix}`, password: 'password123' },
  });
  expect(reg.status()).toBe(201);
}

async function pointAt(page: Page, node: string, lift = 0) {
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const p = await islandProbe(page, (pr: Probe, a: { node: string; lift: number }) => pr.screenOf(a.node, a.lift), { node, lift });
  expect(p, `${node} is in the scene`).not.toBeNull();
  return { x: box.x + p!.x, y: box.y + p!.y };
}

const C_FILES = ['manifest.json', 'base.glb', 'breeding.glb', 'metal.glb', 'scatter.glb'];

test('island C: loads behind ?island=c, buildings open their dialogs, monsters stand on the metal floor', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const requests: string[] = [];
  const responses = new Map<string, number>();
  page.on('request', (r: Request) => requests.push(r.url()));
  page.on('response', (r) => responses.set(new URL(r.url()).pathname, r.status()));

  await register(page, 'islandc');
  expect(await ownEverySpecies(page)).toBe(46);
  await openIsland(page, 46, false, '&island=c');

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
  const origin = new URL(page.url()).origin;
  expect(requests.filter((u) => !u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:'))).toEqual([]);
  for (const f of C_FILES) expect(responses.get(`/assets/island-c/${f}`), f).toBe(200);

  expect(errors, 'uncaught page errors').toEqual([]);
});

test('classic island: no request under /assets/island-c/', async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await register(page, 'islandk');
  expect(await ownEverySpecies(page)).toBe(46);
  await openIsland(page, 46);
  expect(await islandProbe(page, (pr: Probe) => pr.hasNode('building-breeding'))).toBe(true);
  expect(requests.filter((u) => u.includes('/assets/island-c/'))).toEqual([]);
  expect(errors, 'uncaught page errors').toEqual([]);
});
