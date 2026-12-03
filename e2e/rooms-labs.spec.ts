import { expect, test, type Page } from '@playwright/test';
import {
  DESKTOP, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets, keyboardFocus, mockLabs,
  motionSettled, newPlayer, openRoom, reopenRoom, roomDialog, shoot, shootEl, shootTall, shotTimeouts,
  type LabsMock, type Size,
} from './helpers/rooms';
import { menuButton } from './helpers/game';

/**
 * Phòng thí nghiệm room. Two data states:
 * - fresh: a fresh player's real data (nothing owned; the furnace can be bought);
 * - mix (mocked): every state on both shelves: owned, buyable and not usable machines and catalysts.
 * A refused buy is mocked (409 INSUFFICIENT_COINS); a successful buy is real.
 * Assertion tests guard what a picture cannot show. The @shots tests write test-results/rooms/labs-*.png for people to
 * look at, one viewport size per test (`pnpm e2e:shots`).
 */
shotTimeouts();

type State = 'fresh' | 'mix';
const STATES: State[] = ['fresh', 'mix'];
const SIZES: Size[] = [DESKTOP, SHORT, WIDE, PHONE];
const REFUSED = 'Thiếu Xu: cần 150, có 20.';

/** Show a data state: change the mock, reopen the room (it refetches), wait for a fact only that state has. */
async function show(page: Page, labs: LabsMock, state: State) {
  labs.mix = state === 'mix';
  const room = await reopenRoom(page, 'labs');
  await expect(room.getByTestId('lab-item')).toHaveCount(8);
  await expect(room.getByRole('group', { name: 'Lò cao' })).toHaveAttribute('data-state', state === 'fresh' ? 'buy' : 'owned');
  return room;
}

/** Tap "Mua" on the furnace with the refusal mocked: the reason shows at the head of the room. */
async function refuse(page: Page, labs: LabsMock) {
  const room = await show(page, labs, 'fresh');
  labs.refuse = true;
  await room.getByRole('group', { name: 'Lò cao' }).getByRole('button', { name: 'Mua (150 Xu)' }).click();
  await expect(room.getByRole('status')).toHaveText(REFUSED);
  labs.refuse = false;
  return room;
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

test('Phòng thí nghiệm: opens from the header button, closes with Escape and "Đóng", focus ring on "Mua" and "Đóng"', async ({ page }) => {
  await mockLabs(page);
  await newPlayer(page, DESKTOP, 'laba');
  // Chosen from the fan, the room gives focus back to the command button.
  const opener = menuButton(page);
  const room = await openRoom(page, 'labs');
  await expect(room).toHaveAttribute('aria-modal', 'true');
  // Full screen: the room covers the whole viewport.
  const box = (await room.boundingBox())!;
  expect([box.x, box.y, box.width, box.height]).toEqual([0, 0, DESKTOP.width, DESKTOP.height]);
  await page.keyboard.press('Escape');
  await expect(roomDialog(page, 'labs')).toHaveCount(0);
  await expect(opener).toBeFocused();

  await openRoom(page, 'labs');
  const buy = room.getByRole('group', { name: 'Lò cao' }).getByRole('button', { name: 'Mua (150 Xu)' });
  const close = room.getByRole('button', { name: 'Đóng' });
  for (const [el, label] of [[buy, 'Mua'], [close, 'Đóng']] as const) {
    await keyboardFocus(page, el);
    await expectFocusRing(el, label);
  }
  await close.click();
  await expect(roomDialog(page, 'labs')).toHaveCount(0);
});

test('Phòng thí nghiệm: owned, buyable and not usable machines and catalysts each show their state', async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, DESKTOP, 'labs');
  const room = await show(page, labs, 'mix');
  const expected: [string, 'owned' | 'buy' | 'off', string][] = [
    ['Lò cao', 'owned', 'Đã có'],
    ['Buồng áp suất', 'buy', 'Mua (120 Xu)'],
    ['Phòng lạnh', 'off', 'Chưa dùng được'],
    ['Buồng điện phân', 'buy', 'Mua (200 Xu)'],
    ['Xúc tác Fe', 'owned', 'Đã có'],
    ['Xúc tác Pt', 'buy', 'Mua (80 Xu)'],
    ['Xúc tác V2O5', 'off', 'Chưa dùng được'],
    ['Xúc tác MnO2', 'off', 'Chưa dùng được'],
  ];
  for (const [name, state, text] of expected) {
    const item = room.getByRole('group', { name });
    await expect(item, name).toHaveAttribute('data-state', state);
    if (state === 'buy') await expect(item.getByRole('button', { name: text })).toBeEnabled();
    else {
      await expect(item.getByText(text, { exact: true })).toBeVisible();
      await expect(item.getByRole('button')).toHaveCount(0);
    }
    await expect(item.locator('.hud-light')).toHaveAttribute('data-tone', { owned: 'ok', buy: 'standby', off: 'off' }[state]);
  }
  // Owned and buyable catalysts stand in lit tanks; a catalyst that is not usable yet in a powered-down one.
  await expect(room.getByRole('group', { name: 'Xúc tác Fe' }).locator('.hud-tank')).not.toHaveAttribute('data-off');
  await expect(room.getByRole('group', { name: 'Xúc tác V2O5' }).locator('.hud-tank')).toHaveAttribute('data-off', '');
  // The room's own accent (cold indigo), not the market's cyan.
  expect(await room.evaluate((d) => getComputedStyle(d).getPropertyValue('--hud-rgb').trim())).toBe('122 140 255');
});

test('Phòng thí nghiệm: no sideways scroll at any size, 48 px touch targets on a phone, in every state', async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, PHONE, 'labt');
  for (const state of STATES) {
    const room = await show(page, labs, state);
    await expectTouchTargets(room, `390x844 ${state}`);
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectNoSideScroll(page, `${size.name} ${state}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
  }
});

test('Phòng thí nghiệm: a refused buy shows its reason in view; a real buy takes the Xu and the item shows "Đã có"', async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, PHONE, 'labb');
  const coins = page.getByRole('banner').getByLabel('Số Xu');
  const room = await refuse(page, labs);
  await expect(room.getByRole('status')).toBeInViewport();
  await expect(coins).toHaveText('200 Xu');

  const furnace = room.getByRole('group', { name: 'Lò cao' });
  await furnace.getByRole('button', { name: 'Mua (150 Xu)' }).click();
  await expect(furnace).toHaveAttribute('data-state', 'owned');
  await expect(furnace.getByText('Đã có', { exact: true })).toBeVisible();
  await expect(room.getByRole('status')).toHaveCount(0);
  await expect(coins).toHaveText('50 Xu');
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

/** Each state at this size: the viewport shot and, when something is hidden below the fold, the tall shot. */
async function shootStates(page: Page, labs: LabsMock, size: Size, tall: boolean) {
  for (const state of STATES) {
    const room = await show(page, labs, state);
    const name = `labs-${size.name}-${state}`;
    await shoot(page, 'labs', name);
    if (tall) await shootTall(page, 'labs', room, name);
  }
}

test('Phòng thí nghiệm at 1280x720: every state, tall shots, a refused buy, close-ups of the bays and the rack', SHOTS, async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, DESKTOP, 'labss');
  await shootStates(page, labs, DESKTOP, true);
  await refuse(page, labs);
  await shoot(page, 'labs', 'labs-1280x720-refused');
  const room = await show(page, labs, 'mix');
  await shootEl(page, 'labs', room.locator('.lab-devices'), 'labs-state-devices');
  await shootEl(page, 'labs', room.locator('.lab-rack'), 'labs-state-rack');
});

test('Phòng thí nghiệm at 1280x600: every state', SHOTS, async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, SHORT, 'labss');
  await shootStates(page, labs, SHORT, false);
});

test('Phòng thí nghiệm at 1920x1080: every state', SHOTS, async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, WIDE, 'labss');
  await shootStates(page, labs, WIDE, true);
});

test('Phòng thí nghiệm at 390x844: every state, tall shots, a refused buy, motion on', SHOTS, async ({ page }) => {
  const labs = await mockLabs(page);
  await newPlayer(page, PHONE, 'labss');
  await shootStates(page, labs, PHONE, true);
  await refuse(page, labs);
  await shoot(page, 'labs', 'labs-390x844-refused');
  // Motion on (as most players see it): the room slides in, bubbles rise in the lit catalyst tanks.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const room = await show(page, labs, 'mix');
  await motionSettled(room);
  await room.locator('.lab-rack').scrollIntoViewIfNeeded();
  await shoot(page, 'labs', 'labs-390x844-motion', { animations: 'allow' });
});
