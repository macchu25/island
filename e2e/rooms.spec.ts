import { expect, test, type Locator, type Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Visual check of the UI rooms: each room at desktop (1280x720, 1920x1080; 1280x600 once) and phone (390x844), every tab, into
 * test-results/rooms/. Rooms are full screen at every size.
 * The screenshots are for people to look at; the assertions only guard what a picture cannot hide (no sideways scroll,
 * touch targets). Market: one round with a fresh player's real data, one round with every stall state mocked
 * (/api/market/orders and, to show a crate of 99 and products, /api/me; both in this spec only).
 */
const OUT = fileURLToPath(new URL('../test-results/rooms/', import.meta.url));

const SIZES = [
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '390x844', width: 390, height: 844 },
] as const;
const TABS = [
  { key: 'sell', name: 'Thu mua' },
  { key: 'orders', name: 'Đơn hàng' },
] as const;

const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const HOUR = 3_600_000;
const chemOrder = (id: string, buyer: string, chemicalId: string, count: number, reward: number, line: string, ms = 3 * HOUR + 12 * 60_000) =>
  ({ id, templateId: id, buyer, chemicalId, count, reward, line, expiresAt: iso(ms) });

/** Set A: the longest real line, the longest real buyer, a cooling stall and an empty stall. */
const stallsA = () => [
  { id: 'food', name: 'Phố ẩm thực', icon: '🍜', order: chemOrder('a1', 'Xưởng bánh snack', 'n2', 3, 15, 'bơm vào túi snack để bánh không ẩm, không nát'), readyAt: null },
  { id: 'factory', name: 'Khu nhà máy', icon: '🏭', order: chemOrder('a2', 'Hợp tác xã nông nghiệp', 'nh3', 1, 50, 'làm phân bón cho ruộng lúa'), readyAt: null },
  { id: 'city', name: 'Dịch vụ thành phố', icon: '🏙️', order: null, readyAt: iso(30 * 60_000) },
  { id: 'tech', name: 'Kim hoàn và công nghệ', icon: '💍', order: null, readyAt: null },
];
/** Set B: the 72-character line, a product order, an expired order, an order the player can fill. */
const stallsB = () => [
  { id: 'food', name: 'Phố ẩm thực', icon: '🍜', order: chemOrder('b1', 'Quán phở', 'nacl', 4, 15, 'nêm món ăn', 25 * 60_000), readyAt: null },
  { id: 'factory', name: 'Khu nhà máy', icon: '🏭', order: chemOrder('b2', 'Xưởng đóng tàu', 'cu2o', 1, 35, 'pha sơn đáy tàu để hà không bám', -60_000), readyAt: null },
  { id: 'city', name: 'Dịch vụ thành phố', icon: '🏙️', order: chemOrder('b3', 'Xưởng bóng đèn', 'ar', 2, 15, 'bơm vào bóng đèn sợi đốt để dây tóc lâu đứt'), readyAt: null },
  { id: 'tech', name: 'Kim hoàn và công nghệ', icon: '💍', order: { id: 'b4', templateId: 'home-solar', buyer: 'Nhà dân', productId: 'solar', count: 1, reward: 75, line: 'lắp lên mái để có điện', expiresAt: iso(2 * HOUR) }, readyAt: null },
];

async function openMarket(page: Page) {
  const market = page.getByRole('dialog', { name: 'Chợ' });
  if (await market.count() === 0) await page.getByRole('banner').getByRole('button', { name: 'Chợ' }).click();
  await expect(market).toBeVisible();
  return market;
}

/** Wait until fonts, the room's <img>s and its CSS scene pictures have loaded, so a shot never catches a half-drawn room. */
async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const urls = ['/assets/rooms/market/backdrop.webp', '/assets/rooms/market/band.webp'];
    await Promise.all(urls.map((u) => new Promise((r) => { const i = new Image(); i.onload = r; i.onerror = r; i.src = u; })));
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('[role="dialog"] img'));
    await Promise.all(imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; }))));
  });
  // Two frames and a pause: after a viewport change Chromium can paint text one frame late.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(400);
}

/**
 * Every booth with an order shows its reward ("+15 Xu") and its time ("Còn …" / "Đã hết hạn") as real, visible text
 * with a non-zero box inside the viewport width. Each booth is scrolled into view first.
 */
async function expectSlipTexts(page: Page, market: Locator, label: string) {
  const width = page.viewportSize()!.width;
  const stalls = market.getByTestId('stall');
  for (let i = 0; i < await stalls.count(); i++) {
    const stall = stalls.nth(i);
    if (await stall.getByRole('button', { name: 'Giao' }).count() === 0) continue;
    const name = await stall.getAttribute('aria-label');
    for (const text of [/^\+\d+ Xu$/, /^(Còn .+|Đã hết hạn)$/]) {
      const el = stall.getByText(text);
      await el.scrollIntoViewIfNeeded();
      await expect(el, `${label}, ${name}: ${text}`).toBeVisible();
      const box = (await el.boundingBox())!;
      expect(box.width * box.height, `${label}, ${name}: ${text} has no size`).toBeGreaterThan(0);
      expect(box.x, `${label}, ${name}: ${text} starts left of the screen`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${label}, ${name}: ${text} ends right of the screen`).toBeLessThanOrEqual(width);
    }
  }
  // Back to the top, so the next screenshot shows the room as the player first sees it.
  await market.evaluate((d) => {
    for (const el of Array.from(d.querySelectorAll<HTMLElement>('div'))) if (getComputedStyle(el).overflowY === 'auto') el.scrollTop = 0;
  });
}

/** Every tab at every size: viewport shot, a "tall" shot showing the whole scrolled body, and the sideways-scroll check. */
async function shootMarket(page: Page, suffix: string) {
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    // Reopen from the top bar at this size: the "Chợ" button must be reachable on a phone too.
    const open = page.getByRole('dialog', { name: 'Chợ' });
    if (await open.count() > 0) await open.getByRole('button', { name: 'Đóng' }).click();
    const market = await openMarket(page);
    for (const tab of TABS) {
      await market.getByRole('tab', { name: tab.name }).click();
      if (tab.key === 'orders') {
        await expect(market.getByTestId('stall')).toHaveCount(4);
        await expectSlipTexts(page, market, `${size.name}${suffix}`);
      }
      await settle(page);
      const overflow = await page.evaluate(() => {
        const wide = Array.from(document.querySelectorAll<HTMLElement>('body *'))
          .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5)
          .filter((el) => !(el.parentElement && el.parentElement.getBoundingClientRect().right > window.innerWidth + 0.5));
        return {
          px: document.documentElement.scrollWidth - window.innerWidth,
          offenders: wide.slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`),
        };
      });
      expect(overflow.px, `sideways scroll at ${size.name}, ${tab.name}: ${overflow.offenders.join(' | ')}`).toBeLessThanOrEqual(0);
      const name = `market-${tab.key}-${size.name}${suffix}`;
      await page.screenshot({ path: `${OUT}${name}.png` });
      // The scrolling body: grow the viewport by what is hidden below, to see every booth and crate in one picture.
      const hidden = await market.evaluate((d) => {
        const body = Array.from(d.querySelectorAll<HTMLElement>('div')).find((el) => getComputedStyle(el).overflowY === 'auto');
        return body ? body.scrollHeight - body.clientHeight : 0;
      });
      if (hidden > 0) {
        await page.setViewportSize({ width: size.width, height: size.height + hidden });
        await settle(page);
        await page.screenshot({ path: `${OUT}${name}-tall.png` });
        await page.setViewportSize({ width: size.width, height: size.height });
      }
    }
  }
}

test('Chợ room: both tabs at 1280x720, 1920x1080 and 390x844, real and mocked data, no sideways scroll', async ({ page }) => {
  test.setTimeout(480_000);
  mkdirSync(OUT, { recursive: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const reg = await page.request.post('/api/auth/register', {
    data: { email: `room-${suffix}@example.com`, displayName: `room_${suffix}`, password: 'password123' },
  });
  expect(reg.status()).toBe(201);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  await expect(page.getByRole('banner').getByLabel('Số Xu')).toHaveText('200 Xu');

  // Round 1: a fresh player's real data (starter kit, real stalls).
  await shootMarket(page, '-fresh');

  // Touch targets on the phone: every control in the room is at least 48 px tall.
  await page.setViewportSize({ width: 390, height: 844 });
  const market = await openMarket(page);
  for (const tab of TABS) {
    await market.getByRole('tab', { name: tab.name }).click();
    const small = await market.evaluate((d) => Array.from(d.querySelectorAll('button'))
      .map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent, h: b.getBoundingClientRect().height }))
      .filter((b) => b.h < 47.5));
    expect(small, `controls under 48 px in ${tab.name}`).toEqual([]);
  }

  // Round 2: every stall state, a crate of 99 and two products.
  let stalls: unknown[] = stallsA();
  await page.route('**/api/market/orders', (route) => route.fulfill({ json: { stalls } }));
  await page.route('**/api/me', async (route) => {
    const res = await route.fetch();
    const me = (await res.json()) as { inventory: { chemicalId: string; count: number }[]; products: unknown[] };
    me.inventory = me.inventory.map((s) => (s.chemicalId === 'h2' ? { ...s, count: 99 } : s));
    me.products = [{ productId: 'solar', count: 2 }, { productId: 'extinguisher', count: 12 }];
    await route.fulfill({ response: res, json: me });
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  await shootMarket(page, '');

  // A short desktop screen: the header sits over another part of the scene (the tab glass must hold there too).
  await page.setViewportSize({ width: 1280, height: 600 });
  {
    const short = await openMarket(page);
    for (const tab of TABS) {
      await short.getByRole('tab', { name: tab.name }).click();
      await settle(page);
      await page.screenshot({ path: `${OUT}market-${tab.key}-1280x600.png` });
    }
  }

  stalls = stallsB();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.reload();
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height });
    const m = await openMarket(page);
    await m.getByRole('tab', { name: 'Đơn hàng' }).click();
    await expect(m.getByTestId('stall')).toHaveCount(4);
    await expectSlipTexts(page, m, `${size.name}-b`);
    await settle(page);
    // Each booth on its own, at the normal viewport size (no resize involved).
    const st = m.getByTestId('stall');
    for (let i = 0; i < 4; i++) await st.nth(i).screenshot({ path: `${OUT}market-orders-${size.name}-b-stall${i + 1}.png` });
    const hidden = await m.evaluate((d) => {
      const body = Array.from(d.querySelectorAll<HTMLElement>('div')).find((el) => getComputedStyle(el).overflowY === 'auto');
      return body ? body.scrollHeight - body.clientHeight : 0;
    });
    await page.setViewportSize({ width: size.width, height: size.height + Math.max(0, hidden) });
    await settle(page);
    await page.screenshot({ path: `${OUT}market-orders-${size.name}-b-tall.png` });
  }

  // Interaction states, close up at 1280x720 (set B): keyboard focus, hover and pressed on "Giao", a focused tab and
  // close button, a focused stepper and a hovered "Bán". Pressed: the mouse leaves before it is released, so no click.
  await page.setViewportSize({ width: 1280, height: 720 });
  {
    const mk = await openMarket(page);
    await mk.getByRole('tab', { name: 'Đơn hàng' }).click();
    await settle(page);
    const bay = mk.getByRole('group', { name: 'Kim hoàn và công nghệ' });
    const give = bay.getByRole('button', { name: 'Giao' });
    await give.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(give).toBeFocused();
    await bay.screenshot({ path: `${OUT}market-state-give-focus.png` });
    await give.hover();
    await page.waitForTimeout(250);
    await bay.screenshot({ path: `${OUT}market-state-give-hover.png` });
    await page.mouse.down();
    await bay.screenshot({ path: `${OUT}market-state-give-pressed.png` });
    await page.mouse.move(2, 700);
    await page.mouse.up();
    const head = mk.getByRole('tablist');
    await mk.getByRole('tab', { name: 'Thu mua' }).focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await page.screenshot({ path: `${OUT}market-state-tab-focus.png`, clip: { x: 0, y: 0, width: 1280, height: 110 } });
    await mk.getByRole('button', { name: 'Đóng' }).focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    await page.screenshot({ path: `${OUT}market-state-close-focus.png`, clip: { x: 0, y: 0, width: 1280, height: 110 } });
    await expect(head).toBeVisible();
    await mk.getByRole('tab', { name: 'Thu mua' }).click();
    await settle(page);
    const pod = mk.getByTestId('sell-h2').locator('xpath=ancestor::*[@data-testid="crate"]');
    await mk.getByLabel('Tăng h2').focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await mk.getByTestId('sell-h2').hover();
    await page.waitForTimeout(250);
    await pod.screenshot({ path: `${OUT}market-state-pod-focus-hover.png` });
    await page.mouse.move(2, 700);
  }

  // The result line stays pinned at the top of the body: a real sale (success) at phone size, a refused delivery of a
  // mocked order (error) at desktop size.
  await page.setViewportSize({ width: 390, height: 844 });
  let m = await openMarket(page);
  await m.getByRole('tab', { name: 'Thu mua' }).click();
  await m.getByTestId('sell-o2').click();
  await expect(m.getByRole('status')).toHaveText(/Đã bán 1 .*: \+\d+ Xu/);
  await settle(page);
  await page.screenshot({ path: `${OUT}market-sell-390x844-status.png` });
  await page.setViewportSize({ width: 1280, height: 720 });
  m = await openMarket(page);
  await m.getByRole('tab', { name: 'Đơn hàng' }).click();
  await m.getByRole('group', { name: 'Kim hoàn và công nghệ' }).getByRole('button', { name: 'Giao' }).click(); // set B: the solar order the mocked stock can fill
  await expect(m.getByRole('status')).toBeVisible();
  await settle(page);
  await page.screenshot({ path: `${OUT}market-orders-1280x720-status.png` });

  // Motion on (as most players see it): the room slides in; once it has settled every bay is fully painted.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.setViewportSize({ width: 390, height: 844 });
  await m.getByRole('button', { name: 'Đóng' }).click();
  m = await openMarket(page);
  await m.getByRole('tab', { name: 'Đơn hàng' }).click();
  await settle(page);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}market-orders-390x844-motion.png` });
  await m.getByTestId('stall').first().screenshot({ path: `${OUT}market-orders-390x844-motion-stall1.png` });
});
