import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectKitDisabled, expectNoSideScroll, expectTouchTargets,
  keyboardFocus, mockBreeding, motionSettled, newPlayer, openRoom, reopenRoom, roomDialog, sessionsMix, shoot, shootEl,
  shootTall, shotTimeouts, type BreedingMock, type Size,
} from './helpers/rooms';
import { menuButton } from './helpers/game';
import { islandProbe, openIsland, STARTERS_ON_ISLAND, type Probe } from './probe';

/**
 * Phòng lai tạo room. Data states:
 * - fresh: a fresh player's real data (the starter kit: 6 species, 200 Xu, no session; 1000 °C locked behind Lò cao);
 * - incubating (mocked): one session running (25 minutes left), one ready to harvest;
 * - all (mocked): every catalog species owned (46 tray cards), with the incubating sessions.
 * The harvest is mocked (2 NaCl), so no real First Discovery is claimed; a start with enough Xu is real.
 * Assertion tests guard what a picture cannot show. The @shots tests write test-results/rooms/breeding-*.png for people
 * to look at, one viewport size per test (`pnpm e2e:shots`).
 */
shotTimeouts();

type State = 'fresh' | 'incubating' | 'all';
const STATES: State[] = ['fresh', 'incubating', 'all'];
const SIZES: Size[] = [DESKTOP, SHORT, WIDE, PHONE];

/** Show a data state: change the mock, reopen the room (it refetches), wait for a fact only that state has. */
async function show(page: Page, brd: BreedingMock, state: State) {
  brd.sessions = state === 'fresh' ? null : sessionsMix;
  brd.all = state === 'all';
  const room = await reopenRoom(page, 'breeding');
  await expect(room.locator('[data-testid^="pick-"]')).toHaveCount(state === 'all' ? 46 : 6);
  await expect(room.getByTestId('session')).toHaveCount(state === 'fresh' ? 0 : 2);
  return room;
}

/** Put H2 in pod A (×2 when the player has 2) and O2 in pod B, and throw the spark switch (3 Xu): the loop's water recipe. */
async function pickTwo(room: Locator) {
  await room.getByTestId('pick-h2').click();
  const more = room.getByRole('button', { name: 'Tăng A' });
  if (await more.isEnabled()) await more.click();
  await room.getByTestId('pick-o2').click();
  await room.getByRole('group', { name: 'Kích hoạt' }).getByRole('button', { name: 'Tia lửa' }).click();
  await expect(room.getByTestId('slot-A')).toHaveAttribute('data-filled', '');
  await expect(room.getByTestId('slot-B')).toHaveAttribute('data-filled', '');
}

/** Harvest the ready incubator (mocked): the result shows over the room. */
async function harvest(page: Page, room: Locator) {
  const ready = room.getByRole('region', { name: 'Máy đang chạy' }).getByTestId('session').filter({ hasText: 'Xong' });
  await ready.getByRole('button', { name: 'Thu hoạch' }).click();
  const result = page.getByRole('dialog', { name: 'Kết quả' });
  await expect(result.getByTestId('product')).toContainText('×2');
  return result;
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

test('Phòng lai tạo: opens from the header button, full screen, closes with Escape and "Đóng", focus ring on a chip and "Bắt đầu"', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'brda');
  // Chosen from the fan, the room gives focus back to the command button.
  const opener = menuButton(page);
  const room = await openRoom(page, 'breeding');
  await expect(room).toHaveAttribute('aria-modal', 'true');
  const box = (await room.boundingBox())!;
  expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, DESKTOP.width, DESKTOP.height]);
  // The room's own accent (ultraviolet), not the market's cyan or the labs' indigo.
  expect(await room.evaluate((d) => getComputedStyle(d).getPropertyValue('--hud-rgb').trim())).toBe('186 104 255');
  await page.keyboard.press('Escape');
  await expect(roomDialog(page, 'breeding')).toHaveCount(0);
  await expect(opener).toBeFocused();

  await openRoom(page, 'breeding');
  await room.getByTestId('pick-h2').click();
  const chip = room.getByRole('group', { name: 'Áp suất' }).getByRole('button', { name: '10 atm' });
  const start = room.getByRole('button', { name: 'Bắt đầu' });
  const close = room.getByRole('button', { name: 'Đóng' });
  for (const [el, label] of [[chip, '10 atm'], [start, 'Bắt đầu'], [close, 'Đóng']] as const) {
    await keyboardFocus(page, el);
    await expectFocusRing(el, label);
  }
  await close.click();
  await expect(roomDialog(page, 'breeding')).toHaveCount(0);
});

test('Phòng lai tạo: pick two into pods A and B, set a condition, start with enough Xu; the room closes and the fee is paid', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'brds');
  const coins = page.getByRole('banner').getByLabel('Số Xu');
  const room = await openRoom(page, 'breeding');
  await expect(room.getByTestId('slot-A')).toContainText('Chọn quái bên dưới');
  await expect(room.getByTestId('slot-B')).toContainText('(không bắt buộc)');
  await pickTwo(room);
  await expect(room.getByTestId('slot-A')).toContainText('H₂');
  await expect(room.getByLabel('Số lượng A')).toHaveText('2');
  await expect(room.getByTestId('slot-B')).toContainText('O₂');
  await expect(room.getByTestId('pick-h2')).toHaveAttribute('aria-pressed', 'true');
  await expect(room.getByTestId('pick-o2')).toHaveAttribute('aria-pressed', 'true');
  // The machine and the action bar are in view without scrolling.
  await expect(room.getByTestId('slot-A')).toBeInViewport();
  await expect(room.getByTestId('breeding-fee')).toHaveText('Chi phí: 3 Xu');
  await expect(room.getByTestId('breeding-fee')).toBeInViewport();
  const started = page.waitForResponse((r) => r.url().endsWith('/api/breeding') && r.request().method() === 'POST');
  await room.getByRole('button', { name: 'Bắt đầu' }).click();
  expect((await started).status()).toBe(201);
  await expect(roomDialog(page, 'breeding')).toHaveCount(0);
  await expect(coins).toHaveText('197 Xu');
});

test('Phòng lai tạo: a locked condition shows its lock and reason; too little Xu locks "Bắt đầu" with "Thiếu N Xu"', async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, PHONE, 'brdl');
  const room = await openRoom(page, 'breeding');
  const hot = room.getByRole('group', { name: 'Nhiệt độ' }).getByRole('button', { name: /1000 °C/ });
  await expect(hot).toContainText('🔒');
  await expect(hot).toContainText('Cần Lò cao');
  await expectKitDisabled(room, hot, '1000 °C locked');
  await expect(room.getByText('Mở thêm điều kiện ở Phòng thí nghiệm.')).toBeVisible();

  brd.coins = 2;
  const poor = await reopenRoom(page, 'breeding');
  await expect(page.getByRole('banner').getByLabel('Số Xu')).toHaveText('2 Xu');
  await poor.getByTestId('pick-h2').click();
  const start = poor.getByRole('button', { name: 'Bắt đầu' });
  await expect(start).toBeEnabled();
  await poor.getByRole('group', { name: 'Kích hoạt' }).getByRole('button', { name: 'Tia lửa' }).click();
  await expect(poor.getByText('Thiếu 1 Xu', { exact: true })).toBeVisible();
  await expect(poor.getByText('Thiếu 1 Xu', { exact: true })).toBeInViewport();
  await expectKitDisabled(poor, start, 'Bắt đầu, 1 Xu short');
});

test('Phòng lai tạo: a running incubator counts down; the ready one harvests and the result shows over the room', async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, DESKTOP, 'brdh');
  const room = await show(page, brd, 'incubating');
  const sessions = room.getByRole('region', { name: 'Máy đang chạy' });
  const running = sessions.getByTestId('session').filter({ hasText: '2×H₂ + 1×O₂' });
  await expect(running).toContainText(/2[45]:\d\d/);
  await expect(running.getByRole('button', { name: 'Thu hoạch' })).toBeDisabled();
  await expect(running.locator('.hud-incub')).toHaveAttribute('data-state', 'running');
  const ready = sessions.getByTestId('session').filter({ hasText: 'Xong' });
  await expect(ready.locator('.hud-incub')).toHaveAttribute('data-state', 'done');
  // The island's own list is not shown twice while the room is open.
  await expect(page.getByRole('region', { name: 'Máy đang chạy' })).toHaveCount(1);
  // A monster in pod A, so "Bắt đầu" is enabled (and could take focus) when the result opens over it.
  await room.getByTestId('pick-h2').click();
  await expect(room.getByRole('button', { name: 'Bắt đầu' })).toBeEnabled();

  const result = await harvest(page, room);
  await expect(result).toBeInViewport();
  // On top of the room: the point in the middle of the result belongs to it.
  const onTop = await result.locator('.brd-result-card').evaluate((card) => {
    const r = card.getBoundingClientRect();
    return card.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  });
  expect(onTop, 'the result is drawn over the room').toBe(true);
  await expect(result.getByRole('button', { name: 'Đóng' })).toBeFocused();
  // Modal: the room behind is inert, Tab and Shift+Tab stay in the result, the room's "Bắt đầu" cannot take focus.
  await expect(result).toHaveAttribute('aria-modal', 'true');
  const behind = page.getByTestId('breeding-backdrop');
  expect(await behind.evaluate((d) => d.closest('[inert]') !== null), 'the room is inert').toBe(true);
  for (const key of ['Tab', 'Tab', 'Shift+Tab']) {
    await page.keyboard.press(key);
    expect(await result.evaluate((d) => d.contains(document.activeElement)), `focus after ${key}`).toBe(true);
  }
  const start = behind.locator('.hud-btn--primary', { hasText: 'Bắt đầu' });
  await start.evaluate((b) => (b as HTMLElement).focus());
  expect(await start.evaluate((b) => b === document.activeElement), '"Bắt đầu" takes focus behind the result').toBe(false);
  // Escape closes only the result; the room stays open, without the harvested session.
  await page.keyboard.press('Escape');
  await expect(result).toHaveCount(0);
  await expect(room).toBeVisible();
  await expect(room.getByTestId('session')).toHaveCount(1);
  // The harvested incubator is gone: focus goes back into the room, not to the page behind it.
  expect(await room.evaluate((d) => d.contains(document.activeElement)), 'focus inside the room').toBe(true);
});

/** Every tray card shows all of its content (picture, name, formula): no card is squeezed below its content's height. */
async function expectWholeCards(room: Locator, label: string) {
  const squeezed = await room.locator('[data-testid^="pick-"]').evaluateAll((cards) => cards
    .filter((c) => c.scrollHeight > c.clientHeight + 1 || c.getBoundingClientRect().height < 100)
    .map((c) => `${c.getAttribute('data-testid')} ${Math.round(c.getBoundingClientRect().height)} px`));
  expect(squeezed, `squeezed tray cards, ${label}`).toEqual([]);
}

test('Phòng lai tạo: no sideways scroll at any size, 48 px touch targets on a phone, whole tray cards, in every state', async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, PHONE, 'brdt');
  for (const state of STATES) {
    const room = await show(page, brd, state);
    await pickTwo(room);
    await expectTouchTargets(room, `390x844 ${state}`);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `${size.name} ${state}`);
      await expectWholeCards(room, `${size.name} ${state}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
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

test('Phòng lai tạo: opens from the island building; behind the room the island is paused, while the result\'s own 3D reveal keeps drawing', async ({ page }) => {
  test.setTimeout(120_000);
  const brd = await mockBreeding(page);
  brd.sessions = sessionsMix;
  await newPlayer(page, DESKTOP, 'brdi');
  await openIsland(page, STARTERS_ON_ISLAND);
  const pt = await pointAt(page, 'building-breeding', 1.5);
  await page.mouse.click(pt.x, pt.y);
  const room = roomDialog(page, 'breeding');
  await expect(room).toBeVisible();
  await framesOver(page, 2);
  expect(await framesOver(page, 30), 'island frames drawn behind the open room').toBe(0);

  const result = await harvest(page, room);
  const stage = result.locator('.brd-result-stage canvas');
  await expect(stage).toBeVisible();
  // The reveal spins: two pictures of its canvas taken apart differ, while the island still draws nothing.
  const first = await stage.screenshot();
  await expect.poll(async () => !(await stage.screenshot()).equals(first), { timeout: 15_000 }).toBe(true);
  expect(await framesOver(page, 30), 'island frames drawn behind the room and the result').toBe(0);
  await result.getByRole('button', { name: 'Đóng' }).click();
  await expect(result).toHaveCount(0);
  await room.getByRole('button', { name: 'Đóng' }).click();
  await expect(room).toHaveCount(0);
  expect(await framesOver(page, 10), 'the island draws again after the room closes').toBeGreaterThan(0);
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

/** Each state at this size, with two monsters in the pods: the viewport shot and, when asked, the tall shot of the states with sessions (only when something is hidden below the fold). */
async function shootStates(page: Page, brd: BreedingMock, size: Size, tall: boolean) {
  for (const state of STATES) {
    const room = await show(page, brd, state);
    await pickTwo(room);
    // With sessions, the incubators come into view (the right column, or the room on a phone, scrolls to them).
    if (state !== 'fresh') await room.getByRole('region', { name: 'Máy đang chạy' }).scrollIntoViewIfNeeded();
    const name = `breeding-${size.name}-${state}`;
    await shoot(page, 'breeding', name);
    if (tall && state !== 'fresh') await shootTall(page, 'breeding', room, name);
  }
}

test('Phòng lai tạo at 1280x720: empty pods, every state, the result, close-ups of the machine and the instruments', SHOTS, async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, DESKTOP, 'brdss');
  const room = await openRoom(page, 'breeding');
  await shoot(page, 'breeding', 'breeding-1280x720-empty');
  await shootStates(page, brd, DESKTOP, false);
  const again = await show(page, brd, 'incubating');
  await harvest(page, again);
  await shoot(page, 'breeding', 'breeding-1280x720-result');
  await page.keyboard.press('Escape');
  await pickTwo(room);
  await shootEl(page, 'breeding', room.locator('.brd-machine'), 'breeding-state-machine');
  await shootEl(page, 'breeding', room.locator('.brd-conds'), 'breeding-state-instruments');
});

test('Phòng lai tạo at 1280x600: every state', SHOTS, async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, SHORT, 'brdss');
  await shootStates(page, brd, SHORT, false);
});

test('Phòng lai tạo at 1920x1080: every state', SHOTS, async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, WIDE, 'brdss');
  await shootStates(page, brd, WIDE, false);
});

test('Phòng lai tạo at 390x844: empty pods, every state, tall shots, the result, motion on', SHOTS, async ({ page }) => {
  const brd = await mockBreeding(page);
  await newPlayer(page, PHONE, 'brdss');
  await openRoom(page, 'breeding');
  await shoot(page, 'breeding', 'breeding-390x844-empty');
  await shootStates(page, brd, PHONE, true);
  const room = await show(page, brd, 'incubating');
  await room.getByRole('region', { name: 'Máy đang chạy' }).scrollIntoViewIfNeeded();
  await harvest(page, room);
  await shoot(page, 'breeding', 'breeding-390x844-result');
  await page.keyboard.press('Escape');
  // Motion on (as most players see it): the room slides in, bubbles rise in the pods.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const moving = await show(page, brd, 'fresh');
  await pickTwo(moving);
  await motionSettled(moving);
  await moving.getByTestId('slot-A').scrollIntoViewIfNeeded();
  await shoot(page, 'breeding', 'breeding-390x844-motion', { animations: 'allow' });
});
