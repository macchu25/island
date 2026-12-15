import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets,
  expectKitDisabled, keyboardFocus, shotTimeouts, mockMarket, motionSettled, newPlayer, reopenRoom, shoot, shootEl, shootTall, stallsA, stallsB,
  type MarketMock, type Size,
} from './helpers/rooms';

/**
 * Chợ room. Three data states:
 * - fresh: a fresh player's real data (starter kit, real stalls);
 * - A (mocked): the longest real line and buyer, a cooling stall, an empty stall; a crate of 99 and two products;
 * - B (mocked): the 72-character line, a product order, an expired order, an order the player can fill; same stock.
 * Assertion tests guard what a picture cannot show. The @shots tests write test-results/rooms/market-*.png for people
 * to look at (`pnpm e2e:shots`): per viewport size one test for fresh + set A and one for set B, so each stays small.
 */
shotTimeouts();

type State = 'fresh' | 'A' | 'B';
type Tab = 'sell' | 'orders';
const TAB_NAME = { sell: 'Thu mua', orders: 'Đơn hàng' } as const;
const SIZES: Size[] = [DESKTOP, WIDE, PHONE];

/** Show a data state on a tab: change the mocks, reopen the room (it refetches), wait for a fact only that state has. */
async function show(page: Page, mk: MarketMock, state: State, tab: Tab) {
  mk.stalls = state === 'fresh' ? null : state === 'A' ? stallsA : stallsB;
  mk.stock = state !== 'fresh';
  const market = await reopenRoom(page, 'market');
  return showTab(market, state, tab);
}

async function showTab(market: Locator, state: State, tab: Tab) {
  await market.getByRole('tab', { name: TAB_NAME[tab] }).click();
  if (tab === 'orders') {
    await expect(market.getByTestId('stall')).toHaveCount(4);
    if (state === 'A') await expect(market.getByText('Xưởng bánh snack')).toBeVisible();
    if (state === 'B') await expect(market.getByText('Quán phở')).toBeVisible();
  } else {
    await expect(market.getByTestId('product-row')).toHaveCount(state === 'fresh' ? 0 : 2);
    await expect(market.getByTestId('crate').first()).toBeVisible();
  }
  return market;
}

/**
 * Every booth with an order shows its reward ("+15 Xu") and its time ("Còn …" / "Đã hết hạn") as real, visible text
 * with a non-zero box inside the viewport width. Each text is scrolled into view first. One pass in the page per call.
 */
async function expectSlipTexts(market: Locator, label: string) {
  const problems = await market.evaluate((d) => {
    const out: string[] = [];
    const texts = [/^\+\d+ Xu$/, /^(Còn .+|Đã hết hạn)$/];
    for (const stall of Array.from(d.querySelectorAll<HTMLElement>('[data-testid="stall"]'))) {
      if (!Array.from(stall.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Giao')) continue;
      const name = stall.getAttribute('aria-label');
      for (const re of texts) {
        // The innermost element whose text matches.
        const el = Array.from(stall.querySelectorAll<HTMLElement>('*'))
          .filter((e) => re.test(e.textContent?.trim() ?? ''))
          .find((e) => !Array.from(e.children).some((c) => re.test(c.textContent?.trim() ?? '')));
        if (!el) { out.push(`${name}: no ${re}`); continue; }
        el.scrollIntoView({ block: 'nearest' });
        const r = el.getBoundingClientRect();
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) out.push(`${name}: ${re} is hidden`);
        if (r.width * r.height <= 0) out.push(`${name}: ${re} has no size`);
        if (r.left < 0) out.push(`${name}: ${re} starts left of the screen`);
        if (r.right > window.innerWidth) out.push(`${name}: ${re} ends right of the screen`);
      }
    }
    return out;
  });
  expect(problems, label).toEqual([]);
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

test('Chợ: no sideways scroll at any size, 48 px touch targets on a phone, every tab and data state', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, PHONE, 'mka');
  for (const state of ['fresh', 'A', 'B'] as const) {
    for (const tab of ['sell', 'orders'] as const) {
      const market = await show(page, mk, state, tab);
      await expectTouchTargets(market, `390x844 ${state} ${tab}`);
      for (const size of [...SIZES, SHORT]) {
        await page.setViewportSize({ width: size.width, height: size.height });
        await expectNoSideScroll(page, `${size.name} ${state} ${tab}`);
      }
      await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
    }
  }
});

test('Chợ: every order shows its reward and time as visible text, at every size', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, PHONE, 'mks');
  for (const state of ['fresh', 'A', 'B'] as const) {
    const market = await show(page, mk, state, 'orders');
    for (const size of SIZES) {
      await page.setViewportSize({ width: size.width, height: size.height });
      await expectSlipTexts(market, `${size.name} ${state}`);
    }
    await page.setViewportSize({ width: PHONE.width, height: PHONE.height });
  }
});

test('Chợ: the result line shows a sale on a phone and a refused delivery on a desktop, in view', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, PHONE, 'mkr');
  let market = await show(page, mk, 'fresh', 'sell');
  await market.getByTestId('sell-o2').click();
  await expect(market.getByRole('status')).toHaveText(/Đã bán 1 .*: \+\d+ Xu/);
  await expect(market.getByRole('status')).toBeInViewport();
  await page.setViewportSize({ width: DESKTOP.width, height: DESKTOP.height });
  market = await show(page, mk, 'B', 'orders');
  // Set B: the solar order the mocked stock can fill; the real API refuses the mocked order.
  await market.getByRole('group', { name: 'Kim hoàn và công nghệ' }).getByRole('button', { name: 'Giao' }).click();
  await expect(market.getByRole('status')).toBeVisible();
  await expect(market.getByRole('status')).toBeInViewport();
});

test('Chợ: keyboard focus draws a visible ring on a tab, "Đóng", "Giao" and the stepper', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mkf');
  let market = await show(page, mk, 'B', 'orders');
  const give = market.getByRole('group', { name: 'Kim hoàn và công nghệ' }).getByRole('button', { name: 'Giao' });
  const tab = market.getByRole('tab', { name: 'Thu mua' });
  const close = market.getByRole('button', { name: 'Đóng' });
  for (const [el, label] of [[give, 'Giao'], [tab, 'tab Thu mua'], [close, 'Đóng']] as const) {
    await keyboardFocus(page, el);
    await expectFocusRing(el, label);
  }
  // Set B: Quán phở's order is one the player cannot fill, so its "Giao" is disabled.
  await expectKitDisabled(market, market.getByRole('group', { name: 'Phố ẩm thực' }).getByRole('button', { name: 'Giao' }), 'disabled Giao');
  market = await showTab(market, 'B', 'sell');
  const step = market.getByLabel('Tăng h2');
  await keyboardFocus(page, step);
  await expectFocusRing(step, 'Tăng h2');
});

test('Chợ: with motion allowed, the specimen tanks bubble and the creature floats and sways', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mkm');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const market = await show(page, mk, 'B', 'sell');
  const tank = market.getByTestId('crate').first().locator('.hud-tank');
  await expect(tank).toHaveAttribute('data-run', '');
  const motion = await tank.evaluate((t) => {
    const read = (el: Element | null) => {
      const s = el ? getComputedStyle(el) : null;
      return s ? { name: s.animationName, state: s.animationPlayState } : null;
    };
    return { bubble: read(t.querySelector('.hud-tank-bubble')), float: read(t.querySelector('.hud-tank-float')) };
  });
  expect(motion).toEqual({ bubble: { name: 'hud-bubble', state: 'running' }, float: { name: 'hud-float', state: 'running' } });
  // The creature itself sways: its sheet loads near the viewport and plays in place of the static thumb.
  const sheet = tank.locator('.hud-sway-sheet');
  await expect(sheet).toHaveCount(1);
  expect(await sheet.evaluate((e) => ({ name: getComputedStyle(e).animationName, state: getComputedStyle(e).animationPlayState, bg: getComputedStyle(e).backgroundImage })))
    .toEqual({ name: 'hud-sway', state: 'running', bg: expect.stringMatching(/\/assets\/monsters\/sway\/\w+\.webp/) });
  // Reduced motion: nothing moves, in the big tanks and in the small ones on the order cards.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const still = (sel: string) => market.evaluate((d, sel) => Array.from(d.querySelectorAll(sel)).map((e) => getComputedStyle(e).animationName), sel);
  await expect.poll(() => still('.hud-tank-bubble, .hud-tank-float').then((n) => [...new Set(n)])).toEqual(['none']);
  await expect(tank.locator('.hud-sway-sheet'), 'reduced motion shows the static thumb').toHaveCount(0);
  await showTab(market, 'B', 'orders');
  await expect.poll(() => still('.hud-tank--sm .hud-tank-bubble, .hud-tank--sm .hud-tank-float').then((n) => [n.length > 0, ...new Set(n)])).toEqual([true, 'none']);
});

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

/** Both tabs of a state at this size: the viewport shot and, when something is hidden below the fold, the tall shot. */
async function shootTabs(page: Page, mk: MarketMock, state: State, size: Size) {
  for (const tab of ['sell', 'orders'] as const) {
    const market = await show(page, mk, state, tab);
    const name = `market-${tab}-${size.name}${state === 'fresh' ? '-fresh' : ''}`;
    await shoot(page, 'market', name);
    await shootTall(page, 'market', market, name);
  }
}

/** Set B on the orders tab: each booth on its own, then the whole body. */
async function shootSetB(page: Page, mk: MarketMock, size: Size) {
  const market = await show(page, mk, 'B', 'orders');
  const stalls = market.getByTestId('stall');
  for (let i = 0; i < 4; i++) await shootEl(page, 'market', stalls.nth(i), `market-orders-${size.name}-b-stall${i + 1}`);
  await shootTall(page, 'market', market, `market-orders-${size.name}-b`, true);
  return market;
}

for (const size of SIZES) {
  test(`Chợ at ${size.name}: fresh player and set A, both tabs`, SHOTS, async ({ page }) => {
    const mk = await mockMarket(page);
    await newPlayer(page, size, 'mkx');
    await shootTabs(page, mk, 'fresh', size);
    await shootTabs(page, mk, 'A', size);
  });
}

test('Chợ at 1280x720: set B booths, the refused delivery', SHOTS, async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mkx');
  const market = await shootSetB(page, mk, DESKTOP);
  await market.getByRole('group', { name: 'Kim hoàn và công nghệ' }).getByRole('button', { name: 'Giao' }).click();
  await expect(market.getByRole('status')).toBeVisible();
  await shoot(page, 'market', 'market-orders-1280x720-status');
});

test('Chợ at 1920x1080: set B booths', SHOTS, async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, WIDE, 'mkx');
  await shootSetB(page, mk, WIDE);
});

test('Chợ at 390x844: set B booths, a sale, motion on', SHOTS, async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, PHONE, 'mkx');
  await shootSetB(page, mk, PHONE);
  const market = await show(page, mk, 'B', 'sell');
  await market.getByTestId('sell-o2').click();
  await expect(market.getByRole('status')).toHaveText(/Đã bán 1 .*: \+\d+ Xu/);
  await shoot(page, 'market', 'market-sell-390x844-status');
  // Motion on (as most players see it): the room slides in; once it has settled every bay is fully painted.
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const moving = await show(page, mk, 'B', 'orders');
  await motionSettled(moving);
  await shoot(page, 'market', 'market-orders-390x844-motion', { animations: 'allow' });
  await shootEl(page, 'market', moving.getByTestId('stall').first(), 'market-orders-390x844-motion-stall1', { animations: 'allow' });
});

test('Chợ at 1280x600: both tabs (the header over another part of the scene)', SHOTS, async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, SHORT, 'mkx');
  for (const tab of ['sell', 'orders'] as const) {
    await show(page, mk, 'A', tab);
    await shoot(page, 'market', `market-${tab}-1280x600`);
  }
});

test('Chợ close-ups at 1280x720: focus, hover and pressed on "Giao", a focused tab, "Đóng", a pod', SHOTS, async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mkx');
  const market = await show(page, mk, 'B', 'orders');
  const bay = market.getByRole('group', { name: 'Kim hoàn và công nghệ' });
  const give = bay.getByRole('button', { name: 'Giao' });
  await keyboardFocus(page, give);
  await expect(give).toBeFocused();
  await shootEl(page, 'market', bay, 'market-state-give-focus');
  await give.hover();
  await shootEl(page, 'market', bay, 'market-state-give-hover');
  // Pressed: the mouse leaves before it is released, so no click.
  await page.mouse.down();
  await shootEl(page, 'market', bay, 'market-state-give-pressed');
  await page.mouse.move(2, 700);
  await page.mouse.up();
  const top = { x: 0, y: 0, width: DESKTOP.width, height: 110 };
  await keyboardFocus(page, market.getByRole('tab', { name: 'Thu mua' }));
  await shoot(page, 'market', 'market-state-tab-focus', { clip: top });
  const close = market.getByRole('button', { name: 'Đóng' });
  await close.focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(close).toBeFocused();
  await shoot(page, 'market', 'market-state-close-focus', { clip: top });
  await showTab(market, 'B', 'sell');
  const pod = market.getByTestId('sell-h2').locator('xpath=ancestor::*[@data-testid="crate"]');
  await keyboardFocus(page, market.getByLabel('Tăng h2'));
  await market.getByTestId('sell-h2').hover();
  await shootEl(page, 'market', pod, 'market-state-pod-focus-hover');
  await page.mouse.move(2, 700);
});

test('Chợ: on a desktop the floor is shared 3 to 7: the keeper cat\'s stage takes 30% of it and the goods 70%, on both tabs', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mk37');
  for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 810 }, { width: 1920, height: 1080 }]) {
    await page.setViewportSize(size);
    for (const tab of ['sell', 'orders'] as const) {
      const market = await show(page, mk, 'B', tab);
      const box = async (sel: string) => (await market.locator(sel).first().boundingBox())!;
      const [floor, cat, goods] = [await box('.market-floor'), await box('.market-host'), await box('.market-goods')];
      const label = `${size.width}x${size.height} ${tab}`;
      // The shares of what the two sides hold together (the floor less the gap between them).
      expect(cat.width / (cat.width + goods.width), label).toBeCloseTo(0.3, 2);
      expect(cat.x, label).toBeLessThan(goods.x);
      expect(goods.x + goods.width, label).toBeLessThanOrEqual(floor.x + floor.width + 1);
      // The stage is whole on the screen: the cat is not cut off by the window's lower edge.
      expect(cat.y + cat.height, label).toBeLessThanOrEqual(size.height);
      expect(cat.y, label).toBeGreaterThanOrEqual(0);
    }
  }
});

test('Chợ: next to the keeper cat an order slip keeps its text inside its own edge, with two-digit stock, at every desktop width', async ({ page }) => {
  const mk = await mockMarket(page);
  await newPlayer(page, DESKTOP, 'mkslip');
  for (const size of [{ width: 1024, height: 768 }, { width: 1200, height: 800 }, { width: 1280, height: 720 }, { width: 1440, height: 810 }]) {
    await page.setViewportSize(size);
    for (const state of ['A', 'B'] as const) {
      const market = await show(page, mk, state, 'orders');
      // How far any "(bạn có N)" reaches past the slip's right edge less 6 px, with N forced to two digits.
      const past = await market.evaluate((root) => Array.from(root.querySelectorAll<HTMLElement>('.market-order')).flatMap((slip) => {
        const edge = slip.getBoundingClientRect().right - 6;
        return Array.from(slip.querySelectorAll<HTMLElement>('.whitespace-nowrap')).filter((s) => s.textContent?.startsWith('(bạn có')).map((s) => {
          const was = s.textContent;
          s.textContent = '(bạn có 88)';
          const right = s.getBoundingClientRect().right;
          s.textContent = was;
          return Math.round(right - edge);
        });
      }));
      expect(past.length, `${size.width} ${state}: slips measured`).toBeGreaterThan(0);
      expect(Math.max(...past), `${size.width} ${state}: px past the slip's edge`).toBeLessThanOrEqual(0);
    }
  }
});
