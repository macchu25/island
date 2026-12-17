import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { bringIntoView, islandProbe, openIsland, STARTERS_ON_ISLAND } from './probe';

async function clickAt(page: Page, name: string) {
  const pos = await islandProbe(page, (p, id: string) => p.screenOf(id), name);
  expect(pos).toBeTruthy();
  await page.mouse.click(pos!.x, pos!.y);
}

async function landed(page: Page) {
  await expect(page.getByTestId('cloud-hud')).toBeVisible({ timeout: 25000 });
  await expect(page.getByTestId('cloud-flight')).toHaveCount(0, { timeout: 15000 });
}

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  const name = 'Sky' + randomUUID().slice(0, 8);
  const reply = await page.request.post('/api/auth/register', {
    data: { displayName: name, email: name + '@example.com', password: randomUUID() },
  });
  expect(reply.status()).toBe(201);
});

test('the home gate leads through the cloud cover, all three vanes and the journal persist on a round trip', async ({ page }) => {
  test.setTimeout(120000);
  await openIsland(page, STARTERS_ON_ISLAND);
  // The gate is on the island's highest land, outside the start view.
  await bringIntoView(page, 'hover-gas');
  await page.screenshot({ path: 'test-results/gate.png' });
  const home = await islandProbe(page, p => p.camera());
  await clickAt(page, 'hover-gas');
  await expect(page.getByTestId('cloud-flight')).toBeVisible();
  await landed(page);
  const dial = page.locator('.cloud-dials button');
  const levels = page.getByRole('navigation', { name: 'Tầng mây' }).getByRole('button');
  await expect(levels.nth(1)).toBeDisabled();
  await clickAt(page, 'vane-0');
  await expect(dial.first()).toHaveAttribute('data-correct', 'true');
  for (const [index, presses] of [[0, [1, 2, 2]], [1, [0, 1, 2]], [2, [0, 1, 2]]] as const) {
    for (const i of presses) await dial.nth(i).click();
    // The level's rare catch appears when the vanes stand right and is gone once it is caught.
    const rare = 'sky-' + ['h2', 'n2', 'o2'][index];
    await expect.poll(() => islandProbe(page, (p, n: string) => p.hasNode(n), rare)).toBe(true);
    await page.getByRole('button', { name: 'Thu phục' }).click();
    await expect(page.getByRole('status')).toContainText((index + 1) + '/3');
    await expect.poll(() => islandProbe(page, (p, n: string) => p.hasNode(n), rare)).toBe(false);
    if (index < 2) await page.getByRole('button', { name: /^Đến / }).click();
  }
  await page.getByRole('button', { name: 'Về đảo' }).click();
  await expect(page.getByTestId('cloud-hud')).toHaveCount(0);
  await expect(page.getByTestId('cloud-flight')).toHaveCount(0, { timeout: 15000 });
  expect((await islandProbe(page, p => p.camera())).distance).toBeCloseTo(home.distance, 2);
  await openIsland(page, STARTERS_ON_ISLAND, true);
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await page.getByRole('button', { name: 'Đồi Mây' }).click();
  await landed(page);
  await expect(page.getByRole('status')).toContainText('3/3');
});

test('reduced motion allows a keyboard trip and Escape returns to the home island', async ({ page }) => {
  test.setTimeout(70000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openIsland(page, STARTERS_ON_ISLAND);
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await page.getByRole('button', { name: 'Đồi Mây' }).press('Enter');
  await landed(page);
  await expect(page.getByRole('heading', { name: 'Đồi Mây' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('cloud-hud')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Mở menu' })).toBeVisible();
});

test('the pilot cat flies over the islands: a click opens its card, Escape closes the card and stays in the clouds', async ({ page }) => {
  test.setTimeout(120000);
  await openIsland(page, STARTERS_ON_ISLAND);
  await page.getByRole('button', { name: 'Mở menu' }).click();
  await page.getByRole('button', { name: 'Đồi Mây' }).click();
  await landed(page);
  await expect.poll(() => islandProbe(page, (p) => p.hasNode('cloud-cat-pilot')), { timeout: 20000 }).toBe(true);
  // The owner wants no monsters here: none in the sky, none on the layers' buttons.
  for (const id of ['h2', 'o2', 'n2']) expect(await islandProbe(page, (p, n) => p.hasNode(n), 'sky-' + id)).toBe(false);
  await expect(page.locator('.cloud-ui img')).toHaveCount(0);
  const where = () => islandProbe(page, (p) => p.worldOf('cloud-cat-pilot')!);
  const from = await where();
  await expect.poll(async () => { const to = await where(); return Math.hypot(to.x - from.x, to.z - from.z); }, { timeout: 20000 }).toBeGreaterThan(0.5);
  // Its clock is stood at a time when it is in front of the islands, clear of the HUD, so the click lands.
  await page.evaluate(() => { (window as { __catSeconds?: number }).__catSeconds = 18; });
  await page.waitForTimeout(800);
  await clickAt(page, 'hit-cloud-cat-pilot');
  const card = page.getByRole('dialog', { name: 'Mèo Phi Công' });
  await expect(card).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await page.waitForTimeout(500);
  await expect(page.getByTestId('cloud-hud')).toBeVisible();
  await expect(page.getByTestId('cloud-flight')).toHaveCount(0);
});
