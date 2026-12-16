import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets, keyboardFocus, mockCodex,
  motionSettled, newPlayer, openRoom, reopenRoom, roomDialog, shoot, shotTimeouts, type CodexMock, type Size,
} from './helpers/rooms';
import { menuButton } from './helpers/game';
import { bringIntoView, islandProbe, openIsland, type Probe } from './probe';

/**
 * The archive: Codex and Bảng tuần hoàn as rooms, and the monster detail as a modal card over them or over the island.
 * Data states:
 * - fresh: a fresh player's real data (the starter kit: 6 species owned, 40 unknown);
 * - mix (mocked /api/codex): every third chemical unknown, compounds mined but never bred ("chưa lai tạo"), owned ones
 *   with counts and some with a long first-discoverer name.
 * Assertion tests guard what a picture cannot show. The @shots tests write test-results/rooms/codex-*.png and
 * table-*.png for people to look at, one viewport size per test (`pnpm e2e:shots`).
 */
shotTimeouts();

const SIZES: Size[] = [DESKTOP, SHORT, WIDE, PHONE];
const SILVER = '201 214 230';

/** The monster detail card (its dialog is named by the monster's name). */
const detailOf = (page: Page) => page.locator('[role="dialog"][aria-modal="true"]:has(.cdx-detail)');

/** Show a data state in the Codex: change the mock, reopen the room (it refetches), wait for a fact of that state. */
async function showCodex(page: Page, cdx: CodexMock, mix: boolean) {
  cdx.mix = mix;
  const room = await reopenRoom(page, 'codex');
  await expect(room.getByText('???', { exact: true })).toHaveCount(mix ? 15 : 40);
  return room;
}

/** Focus stays inside `layer` after Tab, Tab, Shift+Tab; a control behind it cannot take focus. */
async function expectFocusTrapped(page: Page, layer: Locator, behind: Locator, label: string) {
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    expect(await layer.evaluate((d) => d.contains(document.activeElement)), `${label}: focus after ${key}`).toBe(true);
  }
  await behind.evaluate((b) => (b as HTMLElement).focus());
  expect(await behind.evaluate((b) => b === document.activeElement), `${label}: a control behind takes focus`).toBe(false);
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

test('Codex and Bảng tuần hoàn: each opens from its header button, full screen, in the silver archive; Escape and "Đóng" close it', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'cdxa');
  for (const room of ['codex', 'table'] as const) {
    // Chosen from the fan, the room gives focus back to the command button.
    const dialog = await openRoom(page, room);
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    const box = (await dialog.boundingBox())!;
    expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, DESKTOP.width, DESKTOP.height]);
    expect(await dialog.evaluate((d) => getComputedStyle(d).getPropertyValue('--hud-rgb').trim())).toBe(SILVER);
    expect(await dialog.evaluate((d) => getComputedStyle(d).backgroundImage)).toContain('/assets/rooms/codex/backdrop.webp');
    await page.keyboard.press('Escape');
    await expect(roomDialog(page, room)).toHaveCount(0);
    await expect(menuButton(page)).toBeFocused();
    await openRoom(page, room);
    const close = dialog.getByRole('button', { name: 'Đóng' });
    await keyboardFocus(page, close);
    await expectFocusRing(close, `${room}: Đóng`);
    await close.click();
    await expect(roomDialog(page, room)).toHaveCount(0);
  }
  // The loop spec's way of finding the Codex: the parent of its heading holds the cards and "Đóng".
  await openRoom(page, 'codex');
  const panel = page.getByRole('heading', { name: 'Codex', exact: true }).locator('..');
  await expect(panel.getByRole('button', { name: 'Đóng' })).toHaveCount(1);
  await expect(panel.getByRole('button', { name: 'Xem' })).toHaveCount(6);
  const chip = panel.getByRole('button', { name: 'Hợp chất' });
  await keyboardFocus(page, chip);
  await expectFocusRing(chip, 'filter chip');
});

test('Codex: unknown cards show "???" on a silhouette; a known card opens the detail over the room, which closes back to the Codex; Tab stays in the detail; Escape closes the detail, then the room', async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, DESKTOP, 'cdxd');
  const room = await showCodex(page, cdx, true);
  const unknown = room.locator('.cdx-card').filter({ hasText: '???' }).first();
  await expect(unknown.locator('.hud-sealed img')).toHaveCount(1);
  await expect(room.getByText('chưa lai tạo', { exact: true }).first()).toBeAttached();
  const hydrogen = room.locator('.cdx-card').filter({ hasText: 'H₂' }).first();
  await expect(hydrogen).toContainText('Khám phá bởi Nguyễn Thị Minh Khai');
  const xem = hydrogen.getByRole('button', { name: 'Xem' });
  await keyboardFocus(page, xem);
  await page.keyboard.press('Enter');

  const detail = detailOf(page);
  await expect(detail).toBeVisible();
  await expect(detail.locator('.cdx-detail')).toContainText('H₂ ·');
  await expect(detail.getByRole('button', { name: 'Đóng' })).toBeFocused();
  // On top of the room, which stays open and inert behind it.
  const onTop = await detail.locator('.cdx-detail').evaluate((card) => {
    const r = card.getBoundingClientRect();
    return card.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(onTop, 'the detail is drawn over the room').toBe(true);
  expect(await page.getByTestId('codex-backdrop').evaluate((d) => d.closest('[inert]') !== null), 'the room is inert').toBe(true);
  await expectFocusTrapped(page, detail, room.getByRole('button', { name: 'Hợp chất' }), 'detail over the Codex');

  // Escape: the detail only; focus goes back to "Xem".
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(roomDialog(page, 'codex')).toBeVisible();
  await expect(xem).toBeFocused();
  // "Đóng" on the card also goes back to the Codex.
  await xem.click();
  await detail.getByRole('button', { name: 'Đóng' }).click();
  await expect(detail).toHaveCount(0);
  await expect(roomDialog(page, 'codex')).toBeVisible();
  // Escape again: the room.
  await page.keyboard.press('Escape');
  await expect(roomDialog(page, 'codex')).toHaveCount(0);
});

test('Bảng tuần hoàn: a lit cell opens the detail over the table; it closes back to the table', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'cdxt');
  const table = await openRoom(page, 'table');
  await expect(table.getByTestId('cell')).toHaveCount(118);
  // The starter kit lights 6 cells: H, C, N, O, Na, Cl.
  await expect(table.locator('button[data-testid="cell"]')).toHaveCount(6);
  const h = table.getByRole('button', { name: 'H', exact: true });
  await expect(h).toContainText('×');
  await h.click();
  const detail = detailOf(page);
  await expect(detail).toBeVisible();
  await expect(detail.locator('.cdx-detail')).toContainText('H₂ ·');
  await expectFocusTrapped(page, detail, h, 'detail over the table');
  await page.keyboard.press('Escape');
  await expect(detail).toHaveCount(0);
  await expect(table).toBeVisible();
  await expect(h).toBeFocused();
});

test('Codex, Bảng tuần hoàn and the detail: no sideways page scroll at any size, 48 px touch targets on a phone', async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, PHONE, 'cdxs');
  for (const mix of [false, true]) {
    const codex = await showCodex(page, cdx, mix);
    await expectTouchTargets(codex, `Codex 390x844 ${mix ? 'mix' : 'fresh'}`);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `Codex ${size.name} ${mix ? 'mix' : 'fresh'}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
    await page.keyboard.press('Escape');
    const table = await openRoom(page, 'table');
    await expectTouchTargets(table, `table 390x844 ${mix ? 'mix' : 'fresh'}`);
    // The table keeps its cell size and scrolls sideways inside its own frame, never the page.
    const frame = table.locator('.cdx-table-scroll');
    expect(await frame.evaluate((f) => f.scrollWidth > f.clientWidth), 'the table scrolls inside its frame on a phone').toBe(true);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `table ${size.name} ${mix ? 'mix' : 'fresh'}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
    await table.getByRole('button', { name: 'H', exact: true }).click();
    const detail = detailOf(page);
    await expect(detail).toBeVisible();
    await expectTouchTargets(detail, 'detail 390x844');
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `detail ${size.name}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(table).toHaveCount(0);
  }
});

/** Moves the mouse onto a scene node (projected through the live camera) and returns the page point. */
async function pointAt(page: Page, node: string, lift = 0) {
  const box = (await page.getByTestId('island').locator('canvas').boundingBox())!;
  const p = await islandProbe(page, (pr: Probe, a: { node: string; lift: number }) => pr.screenOf(a.node, a.lift), { node, lift });
  expect(p, `${node} is in the scene`).not.toBeNull();
  return { x: box.x + p!.x, y: box.y + p!.y };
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

/**
 * The detail's own 3D canvas keeps drawing: once its model has loaded and settled (2 s, as for the screenshots), two
 * pictures of it taken apart still differ (the idle motion), so the change is not the model arriving.
 */
async function expectCanvasDraws(page: Page, detail: Locator, label: string) {
  const canvas = detail.locator('.cdx-stage canvas');
  await expect(canvas).toBeVisible();
  await page.waitForTimeout(2_000);
  const first = await canvas.screenshot();
  await expect.poll(async () => !(await canvas.screenshot()).equals(first), { timeout: 15_000, message: label }).toBe(true);
}

test('the detail over the island from a monster click, and over the Codex: its own canvas draws in both; the island draws behind it only when no room is open', async ({ page }) => {
  test.setTimeout(120_000);
  await newPlayer(page, DESKTOP, 'cdxi');
  await openIsland(page, 6);
  const scale = await islandProbe(page, (pr: Probe) => pr.limits.monsterScale);
  // The gas habitat (Đồi mây) is on the hill at the back, outside the start view: zoom out to it first.
  await bringIntoView(page, 'island-monster-h2', 0.5 * scale);
  const pt = await pointAt(page, 'island-monster-h2', 0.5 * scale);
  await page.mouse.click(pt.x, pt.y);
  const detail = detailOf(page);
  await expect(detail).toBeVisible();
  await expect(detail.locator('.cdx-detail')).toContainText('H₂ ·');
  await expect(detail).toHaveAttribute('aria-modal', 'true');
  expect(await page.getByTestId('island').evaluate((d) => d.closest('[inert]') !== null), 'the island is inert behind the card').toBe(true);
  // No room: the island keeps drawing behind the card, and the card's own canvas draws.
  expect(await framesOver(page, 10), 'island frames behind the card').toBeGreaterThan(0);
  await expectCanvasDraws(page, detail, 'detail canvas over the island');
  await expectFocusTrapped(page, detail, menuButton(page), 'detail over the island');
  await detail.getByRole('button', { name: 'Đóng' }).click();
  await expect(detail).toHaveCount(0);
  // The closed fan of the command button is inert by design (out of reach until it opens); nothing else stays inert.
  expect(await page.evaluate(() => Array.from(document.querySelectorAll('[inert]')).filter((el) => !el.matches('.hud-fan')).length), 'nothing stays inert').toBe(0);

  // Over the Codex: the room pauses the island; the card's canvas still draws.
  const room = await openRoom(page, 'codex');
  await framesOver(page, 2);
  expect(await framesOver(page, 30), 'island frames behind the Codex').toBe(0);
  await room.locator('.cdx-card').filter({ hasText: 'H₂' }).getByRole('button', { name: 'Xem' }).click();
  await expect(detail).toBeVisible();
  await expectCanvasDraws(page, detail, 'detail canvas over the Codex');
  expect(await framesOver(page, 30), 'island frames behind the Codex and the card').toBe(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(roomDialog(page, 'codex')).toHaveCount(0);
  expect(await framesOver(page, 10), 'the island draws again after the room closes').toBeGreaterThan(0);
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

/** The detail card, settled: the scene pictures, then a moment for its model to load and draw. */
async function shootDetail(page: Page, name: string) {
  const detail = detailOf(page);
  await expect(detail).toBeVisible();
  await page.waitForTimeout(2_000);
  await shoot(page, 'codex', name);
}

/** The Codex fresh and mixed, the compounds filter, the table fresh and mixed, the detail over each room. */
async function shootArchive(page: Page, cdx: CodexMock, size: Size) {
  await showCodex(page, cdx, false);
  await shoot(page, 'codex', `codex-${size.name}-fresh`);
  const mix = await showCodex(page, cdx, true);
  await shoot(page, 'codex', `codex-${size.name}-mix`);
  // Compounds: "chưa lai tạo", unknown compounds with their element plates.
  await mix.getByRole('button', { name: 'Hợp chất' }).click();
  await mix.getByText('chưa lai tạo', { exact: true }).first().scrollIntoViewIfNeeded();
  await shoot(page, 'codex', `codex-${size.name}-compounds`);
  await mix.getByRole('button', { name: 'Tất cả' }).click();
  await mix.locator('.cdx-card').filter({ hasText: 'H₂' }).first().scrollIntoViewIfNeeded();
  await mix.locator('.cdx-card').filter({ hasText: 'H₂' }).first().getByRole('button', { name: 'Xem' }).click();
  await shootDetail(page, `codex-${size.name}-detail`);
  // Escape twice: the detail, then the Codex.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  const table = await openRoom(page, 'table');
  await shoot(page, 'table', `table-${size.name}-mix`);
  await table.getByRole('button', { name: 'N', exact: true }).click();
  await shootDetail(page, `table-${size.name}-detail`);
  await page.keyboard.press('Escape');
  cdx.mix = false;
  await reopenRoom(page, 'table');
  await shoot(page, 'table', `table-${size.name}-fresh`);
}

test('archive at 1280x720: Codex fresh, mixed and compounds, the table, the detail over the Codex, the table and the island', SHOTS, async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, DESKTOP, 'cdxss');
  await shootArchive(page, cdx, DESKTOP);
  await page.keyboard.press('Escape');
  await openIsland(page, 6);
  const scale = await islandProbe(page, (pr: Probe) => pr.limits.monsterScale);
  // The gas habitat (Đồi mây) is on the hill at the back, outside the start view: zoom out to it first.
  await bringIntoView(page, 'island-monster-o2', 0.5 * scale);
  const pt = await pointAt(page, 'island-monster-o2', 0.5 * scale);
  await page.mouse.click(pt.x, pt.y);
  await shootDetail(page, 'codex-1280x720-island-detail');
});

test('archive at 1280x600', SHOTS, async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, SHORT, 'cdxss');
  await shootArchive(page, cdx, SHORT);
});

test('archive at 1920x1080', SHOTS, async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, WIDE, 'cdxss');
  await shootArchive(page, cdx, WIDE);
});

test('archive at 390x844: also the detail over the island', SHOTS, async ({ page }) => {
  const cdx = await mockCodex(page);
  await newPlayer(page, PHONE, 'cdxss');
  await shootArchive(page, cdx, PHONE);
  await page.keyboard.press('Escape');
  await openIsland(page, 6);
  const scale = await islandProbe(page, (pr: Probe) => pr.limits.monsterScale);
  // The gas habitat (Đồi mây) is on the hill at the back, outside the start view: zoom out to it first.
  await bringIntoView(page, 'island-monster-o2', 0.5 * scale);
  const pt = await pointAt(page, 'island-monster-o2', 0.5 * scale);
  await page.mouse.click(pt.x, pt.y);
  await shootDetail(page, 'codex-390x844-island-detail');
  // Motion on (as most players see it): the room slides in. The slide is a transform on the room frame, which holds
  // filtered children (silhouettes), so text must stay painted through it: one picture half way (the slide paused at
  // 100 of its 200 ms) and one after it has finished.
  await page.keyboard.press('Escape');
  await expect(detailOf(page)).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const room = await openRoom(page, 'codex');
  const sliding = await room.evaluate((d) => d.getAnimations().map((a) => {
    a.pause();
    a.currentTime = 100;
    return (a as CSSAnimation).animationName;
  }));
  expect(sliding, 'the room-in slide runs on the frame').toContain('room-in');
  await expect(room.getByText('???', { exact: true })).toHaveCount(40);
  await shoot(page, 'codex', 'codex-390x844-motion-mid', { animations: 'allow' });
  await room.evaluate((d) => d.getAnimations().forEach((a) => a.play()));
  await motionSettled(room);
  await shoot(page, 'codex', 'codex-390x844-motion', { animations: 'allow' });
});
