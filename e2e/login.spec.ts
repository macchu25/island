import { expect, request, test, type Page } from '@playwright/test';
import { E2E_WEB_URL } from './env';
import { gameUrl } from './helpers/game';
import { DESKTOP, OUT, SHOTS, WIDE, expectNoSideScroll, shotTimeouts, type Size } from './helpers/rooms';
import { mkdirSync } from 'node:fs';

/**
 * The title screen (log in, register): it renders without the 3D game code, fetches that chunk in the background, and
 * logs a player in. The @shots tests write test-results/rooms/login-*.png and register-error-*.png.
 */
shotTimeouts();

/** A player made through the API in a context of its own, so the page stays logged out. */
async function makePlayer(prefix: string) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const user = { email: `${prefix}-${suffix}@example.com`, displayName: `${prefix}_${suffix}`.slice(0, 20), password: 'password123' };
  const api = await request.newContext({ baseURL: E2E_WEB_URL });
  expect((await api.post('/api/auth/register', { data: user })).status()).toBe(201);
  await api.dispose();
  return user;
}

/** The game chunk (LabScreen-*.js) was requested by the page. */
const gameChunkLoaded = (page: Page) => page.evaluate(() =>
  performance.getEntriesByType('resource').some((e) => /\/assets\/LabScreen-[\w-]+\.js$/.test(e.name)));

test('title screen: wordmark, five monsters, tabs and the form; the game chunk loads in the background; log in opens the game', async ({ page }) => {
  const user = await makePlayer('login');
  await page.setViewportSize({ width: DESKTOP.width, height: DESKTOP.height });
  await page.goto(gameUrl());
  await expect(page.getByRole('heading', { level: 1, name: 'CHEMIMON' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Đăng nhập' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.auth-lineup img')).toHaveCount(5);
  await expect(page.locator('.auth-lineup')).toHaveAttribute('aria-hidden', 'true');
  await expectNoSideScroll(page, 'title screen');
  // The entry chunk holds no 3D code: the game screen comes as its own chunk, fetched once the title screen painted.
  await expect.poll(() => gameChunkLoaded(page), { timeout: 15_000 }).toBe(true);
  expect(await page.evaluate(() => typeof (window as unknown as { __island?: unknown }).__island)).toBe('undefined');

  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mật khẩu').fill(user.password);
  const login = page.waitForResponse('**/api/auth/login');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  expect((await login).ok()).toBe(true);
  await expect(page.getByRole('banner').getByText(user.displayName)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('banner').getByLabel('Số Xu')).toHaveText('200 Xu');
  await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
});

test('title screen: a wrong password shows the old sentence in the error style; register shows a taken name under its field', async ({ page }) => {
  const user = await makePlayer('loginerr');
  await page.goto(gameUrl());
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mật khẩu').fill('wrong-password');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Email hoặc mật khẩu không đúng');
  await page.getByRole('tab', { name: 'Đăng ký' }).click();
  await page.getByLabel('Email').fill(`other-${user.email}`);
  await page.getByLabel('Tên hiển thị').fill(user.displayName);
  await page.getByLabel('Mật khẩu').fill('password123');
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Tên hiển thị đã có người dùng');
  await expect(page.getByLabel('Tên hiển thị')).toHaveAttribute('aria-invalid', 'true');
});

test('the game chunk fails to load after log in: the connection-error block; "Thử lại" loads the game', async ({ page }) => {
  const user = await makePlayer('chunk');
  const chunk = { fail: true };
  await page.route(/\/assets\/LabScreen-[\w-]+\.js$/, (route) => (chunk.fail ? route.abort('failed') : route.fallback()));
  await page.goto(gameUrl());
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Mật khẩu').fill(user.password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Không kết nối được máy chủ.');
  chunk.fail = false;
  await page.getByRole('button', { name: 'Thử lại' }).click();
  // A new import; if the browser kept the failed module, the second "Thử lại" reloads the page.
  const banner = page.getByRole('banner').getByText(user.displayName);
  await expect(banner.or(page.getByRole('alert'))).toBeVisible();
  const reloaded = await page.getByRole('alert').isVisible();
  if (reloaded) await page.getByRole('button', { name: 'Thử lại' }).click();
  console.log(`game chunk retry: ${reloaded ? 'the new import failed again; the page reloaded' : 'the new import loaded the game'}`);
  await expect(banner).toBeVisible();
  await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
});

test('title screen on a short window (1280 x 480): the card scrolls in its layer; its tabs and the register button are both reachable', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 480 });
  await page.goto(gameUrl());
  await page.getByRole('tab', { name: 'Đăng ký' }).click();
  const layer = page.locator('.auth-scroll');
  const dims = await layer.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(dims.scroll, 'the register card is taller than a 480 px window').toBeGreaterThan(dims.client);
  // The card is centred without a transform (its kit buttons carry a filter glow).
  expect(await page.locator('.auth-card').evaluate((el) => {
    const c = getComputedStyle(el);
    return [c.transform, c.translate, c.scale, c.rotate];
  })).toEqual(['none', 'none', 'none', 'none']);
  // Top of the layer: the tabs are on screen, below the window's top edge.
  await layer.evaluate((el) => el.scrollTo(0, 0));
  const tab = (await page.getByRole('tab', { name: 'Đăng nhập' }).boundingBox())!;
  expect(tab.y).toBeGreaterThanOrEqual(0);
  // Bottom of the layer: the register button is on screen, above the window's bottom edge.
  await layer.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const submit = (await page.getByRole('button', { name: 'Đăng ký', exact: true }).boundingBox())!;
  expect(submit.y + submit.height).toBeLessThanOrEqual(480);
  expect(submit.y).toBeGreaterThanOrEqual(0);
  // The page itself does not scroll: only the card's layer does.
  expect(await page.evaluate(() => document.scrollingElement!.scrollHeight <= window.innerHeight)).toBe(true);
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

async function shootTitle(page: Page, size: Size) {
  mkdirSync(OUT, { recursive: true });
  const user = await makePlayer('loginss');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(gameUrl());
  await expect(page.getByRole('tab', { name: 'Đăng nhập' })).toBeVisible();
  const settle = () => page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map((i) => i.decode().catch(() => undefined)));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await settle();
  await page.screenshot({ path: `${OUT}login-${size.name}.png`, animations: 'disabled', caret: 'hide' });
  await page.getByRole('tab', { name: 'Đăng ký' }).click();
  await page.getByLabel('Email').fill(`new-${user.email}`);
  await page.getByLabel('Tên hiển thị').fill(user.displayName);
  await page.getByLabel('Mật khẩu').fill('password123');
  await page.getByRole('button', { name: 'Đăng ký', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('Tên hiển thị đã có người dùng');
  await page.mouse.move(0, 0);
  await settle();
  await page.screenshot({ path: `${OUT}register-error-${size.name}.png`, animations: 'disabled', caret: 'hide' });
}

test('title screen at 1280x720', SHOTS, async ({ page }) => {
  await shootTitle(page, DESKTOP);
});

test('title screen at 1920x1080', SHOTS, async ({ page }) => {
  await shootTitle(page, WIDE);
});
