import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets, jobsFull,
  jobsOne, expectKitDisabled, keyboardFocus, shotTimeouts, mockWorkshop, motionSettled, newPlayer, reopenRoom, shoot, shootEl, shootTall,
  type Size, type WorkshopMock,
} from './helpers/rooms';

/**
 * Xưởng chế tạo room. Three data states:
 * - fresh: a fresh player's real data (two free recipes, seven blueprints, nothing in the bays);
 * - one (mocked): one bay running, one idle; enough, short and half-short recipes; five unlocked, four locked;
 * - full (mocked): both bays busy, one done ("Nhận"); every "Chế tạo" says "Hết chỗ".
 * Assertion tests guard what a picture cannot show. The @shots tests write test-results/rooms/workshop-*.png for people
 * to look at, one viewport size per test (`pnpm e2e:shots`).
 */
shotTimeouts();

type State = 'fresh' | 'one' | 'full';
const STATES: State[] = ['fresh', 'one', 'full'];
const SIZES: Size[] = [DESKTOP, SHORT, WIDE, PHONE];

/** Show a data state: change the mock, reopen the room (it refetches), wait for a fact only that state has. */
async function show(page: Page, ws: WorkshopMock, state: State) {
  ws.jobs = state === 'fresh' ? null : state === 'one' ? jobsOne : jobsFull;
  const shop = await reopenRoom(page, 'workshop');
  await expect(shop.getByTestId('product')).toHaveCount(9);
  await expect(shop.getByTestId('job')).toHaveCount(STATES.indexOf(state));
  // Real stock has no Al; the mocked stock has 4.
  await expect(shop.getByRole('img', { name: state === 'fresh' ? 'Al 0/2' : 'Al 4/2' })).toBeVisible();
  return shop;
}

/** Collect the done bay (collect is mocked): the result notice under the bays. */
async function collect(page: Page, ws: WorkshopMock) {
  const shop = await show(page, ws, 'full');
  await shop.getByTestId('job').getByRole('button', { name: 'Nhận' }).click();
  await expect(shop.getByTestId('job-result')).toContainText('Nhận về: 1 Thanh thép');
  return shop;
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

test('Xưởng chế tạo: no sideways scroll at any size, 48 px touch targets on a phone, in every state', async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, PHONE, 'wsa');
  for (const state of STATES) {
    const shop = await show(page, ws, state);
    await expectTouchTargets(shop, `390x844 ${state}`);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `${size.name} ${state}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
  }
});

test('Xưởng chế tạo: collecting a finished job shows "Nhận về" in view, and "Ẩn kết quả" hides it', async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, PHONE, 'wsr');
  const shop = await collect(page, ws);
  const note = shop.getByTestId('job-result');
  await expect(note).toBeInViewport();
  await shop.getByRole('button', { name: 'Ẩn kết quả' }).click();
  await expect(note).toHaveCount(0);
});

test('Xưởng chế tạo: keyboard focus draws a visible ring on "Chế tạo", "Mua bản vẽ" and "Đóng"', async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, DESKTOP, 'wsf');
  const shop = await show(page, ws, 'one');
  const craft = shop.getByRole('group', { name: 'Lon nhôm' }).getByRole('button', { name: 'Chế tạo' });
  const buy = shop.getByRole('group', { name: 'Chip điện tử' }).getByRole('button', { name: 'Mua bản vẽ (150 Xu)' });
  const close = shop.getByRole('button', { name: 'Đóng' });
  for (const [el, label] of [[craft, 'Chế tạo'], [buy, 'Mua bản vẽ'], [close, 'Đóng']] as const) {
    await keyboardFocus(page, el);
    await expectFocusRing(el, label);
  }
  // "Cuộn dây điện" is short of an ingredient in this state, so its "Chế tạo" is disabled.
  await expectKitDisabled(shop, shop.getByRole('group', { name: 'Cuộn dây điện' }).getByRole('button', { name: 'Chế tạo' }), 'disabled Chế tạo');
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

/** Each state at this size: the viewport shot and, when something is hidden below the fold, the tall shot. */
async function shootStates(page: Page, ws: WorkshopMock, size: Size, tall: boolean) {
  for (const state of STATES) {
    const shop = await show(page, ws, state);
    const name = `workshop-${size.name}-${state}`;
    await shoot(page, 'workshop', name);
    if (tall) await shootTall(page, 'workshop', shop, name);
  }
}

test('Xưởng chế tạo at 1280x720: every state, tall shots, the result notice', SHOTS, async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, DESKTOP, 'wss');
  await shootStates(page, ws, DESKTOP, true);
  await collect(page, ws);
  await shoot(page, 'workshop', 'workshop-1280x720-result');
});

test('Xưởng chế tạo at 1280x600: every state', SHOTS, async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, SHORT, 'wss');
  await shootStates(page, ws, SHORT, false);
});

test('Xưởng chế tạo at 1920x1080: every state', SHOTS, async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, WIDE, 'wss');
  await shootStates(page, ws, WIDE, true);
});

test('Xưởng chế tạo at 390x844: every state, tall shots, the result notice, motion on', SHOTS, async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, PHONE, 'wss');
  await shootStates(page, ws, PHONE, true);
  await collect(page, ws);
  await shoot(page, 'workshop', 'workshop-390x844-result');
  // Motion on (as most players see it): the room slides in and the finished product bobs.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const shop = await show(page, ws, 'full');
  await motionSettled(shop);
  await shoot(page, 'workshop', 'workshop-390x844-motion', { animations: 'allow' });
});

test('Xưởng chế tạo close-ups at 1280x720: a done bay, a short recipe, a locked blueprint with focus and hover', SHOTS, async ({ page }) => {
  const ws = await mockWorkshop(page);
  await newPlayer(page, DESKTOP, 'wss');
  const shop = await show(page, ws, 'full');
  await shootEl(page, 'workshop', shop.getByRole('region', { name: 'Việc đang làm' }), 'workshop-state-bays');
  await shootEl(page, 'workshop', shop.getByRole('group', { name: 'Cuộn dây điện' }), 'workshop-state-short');
  const chip = shop.getByRole('group', { name: 'Chip điện tử' });
  const buy = chip.getByRole('button', { name: 'Mua bản vẽ (150 Xu)' });
  await keyboardFocus(page, buy);
  await expect(buy).toBeFocused();
  await shootEl(page, 'workshop', chip, 'workshop-state-locked-focus');
  await buy.hover();
  await shootEl(page, 'workshop', chip, 'workshop-state-locked-hover');
  await page.mouse.move(2, 700);
});
