import { expect, test, type Page } from '@playwright/test';
import { openFromMenu } from './helpers/game';
import { DESKTOP, newPlayer, shotTimeouts } from './helpers/rooms';

/**
 * Each mining place has its own rule (docs/specs/2026-12-04-mining-island-design.md, section 5). Two of the four rule
 * kinds end to end on the real stack, each with a fresh player (6 starters x 4, 200 Xu): a choice trip and the gate.
 * EXPEDITION_TIME_SCALE is 0.002, so a 1800 s trip is back after 3.6 s.
 */
shotTimeouts();

const coinsOf = (page: Page) => page.getByRole('banner').getByLabel('Số Xu');
async function openDock(page: Page) {
  await openFromMenu(page, 'Khai thác');
  const dock = page.getByRole('dialog', { name: 'Bến khai thác' });
  await expect(dock).toBeVisible();
  return dock;
}
const sent = (page: Page) => page.waitForResponse((r) => r.url().endsWith('/api/expeditions') && r.request().method() === 'POST');
const collected = (page: Page) => page.waitForResponse((r) => /\/api\/expeditions\/[^/]+\/collect$/.test(r.url()) && r.request().method() === 'POST');

test('copper mine: the deep tunnel costs 25 Xu, takes longer and brings 10 CuO', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'mine');
  const dock = await openDock(page);
  const copper = dock.getByTestId('place').filter({ hasText: 'Mỏ đồng' });
  await expect(copper.getByTestId('rule-copper')).toContainText('Chọn hầm nông hoặc hầm sâu.');
  await copper.getByRole('button', { name: 'Gửi quái' }).click();
  await expect(copper.getByTestId('option-shallow')).toHaveAttribute('aria-pressed', 'true');
  await expect(copper.getByTestId('trip-summary')).toContainText('4×CuO · 15 phút · phí 10 Xu');
  await copper.getByTestId('option-deep').click();
  await expect(copper.getByTestId('trip-summary')).toContainText('10×CuO · 30 phút · phí 25 Xu');
  await expect(copper.getByTestId('pick-c')).toContainText('10×CuO');

  const post = sent(page);
  await copper.getByTestId('pick-c').click();
  const res = await post;
  expect(res.status()).toBe(201);
  expect(res.request().postDataJSON()).toEqual({ placeId: 'copper', chemicalId: 'c', optionId: 'deep' });
  await expect(coinsOf(page)).toHaveText('175 Xu');
  const trip = dock.getByTestId('trip');
  await expect(trip).toContainText('Mỏ đồng · Hầm sâu · C');

  const got = collected(page);
  await trip.getByRole('button', { name: 'Nhận' }).click({ timeout: 15_000 });
  const body = (await (await got).json()) as { products: { chemicalId: string; count: number }[] };
  expect(body.products).toEqual([{ chemicalId: 'cuo', count: 10 }]);
  await expect(dock.getByTestId('trip-result')).toContainText('+10 CuO');
});

test('volcano: gas monsters are refused in the tray, a solid one goes and brings sulfur', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'volc');
  const dock = await openDock(page);
  const volcano = dock.getByTestId('place').filter({ hasText: 'Miệng núi lửa' });
  await expect(volcano.getByTestId('rule-volcano')).toContainText('Chỉ quái thể rắn được vào.');
  await volcano.getByRole('button', { name: 'Mua giấy phép · 100 Xu' }).click();
  await expect(coinsOf(page)).toHaveText('100 Xu');
  await volcano.getByRole('button', { name: 'Gửi quái' }).click();

  for (const gas of ['h2', 'o2', 'n2', 'cl2']) {
    await expect(volcano.getByTestId(`pick-${gas}`)).toBeDisabled();
    await expect(volcano.getByTestId(`pick-${gas}`)).toContainText('Chỉ quái thể rắn được vào.');
  }
  await expect(volcano.getByTestId('pick-na')).toBeEnabled();
  // The server refuses the same monster, whatever the page offers.
  const direct = await page.request.post('/api/expeditions', { data: { placeId: 'volcano', chemicalId: 'h2' } });
  expect(direct.status()).toBe(409);
  expect(((await direct.json()) as { error: { code: string } }).error.code).toBe('SENDER_NOT_ALLOWED');
  await expect(coinsOf(page)).toHaveText('100 Xu');

  const post = sent(page);
  await volcano.getByTestId('pick-c').click();
  expect((await post).status()).toBe(201);
  await expect(coinsOf(page)).toHaveText('70 Xu');
  const got = collected(page);
  await dock.getByTestId('trip').getByRole('button', { name: 'Nhận' }).click({ timeout: 15_000 });
  const body = (await (await got).json()) as { products: { chemicalId: string; count: number }[] };
  // Carbon lives in the crystal garden, the volcano's bonus group: 4 x 1.5.
  expect(body.products).toEqual([{ chemicalId: 's8', count: 6 }]);
});
