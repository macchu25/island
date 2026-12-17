import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP, MIN, OUT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets, iso, jobsFull,
  keyboardFocus, mockBreeding, newPlayer, sessionsMix, shotTimeouts, type Size,
} from './helpers/rooms';
import { gameUrl, menuButton, openFromMenu } from './helpers/game';
import { islandProbe, openIsland, STARTERS_ON_ISLAND, type Probe } from './probe';

/**
 * The island HUD in style 4: the player plate (initials, name, Xu), the command button and its fan of 9 buttons, the
 * extractor tile, the quest panel and the running lists. Desktop only (the owner dropped phones). Real data for a fresh player, mocked running sessions, workshop jobs and
 * expedition trips for the rows (the harvest and the collects are mocked, so no real discovery is claimed).
 * Assertion tests guard behaviour and layout; the @shots tests write test-results/rooms/hud-*.png for people to look at.
 */
shotTimeouts();

/** Each room button of the fan, in order, and the dialog it opens; then "Cài đặt". */
const OPENS = [
  ['Lai tạo', 'Phòng lai tạo'],
  ['Chợ', 'Chợ'],
  ['Khai thác', 'Bến khai thác'],
  ['Xưởng', 'Xưởng chế tạo'],
  ['Thí nghiệm', 'Phòng thí nghiệm'],
  ['Codex', 'Codex'],
  ['Bảng tuần hoàn', 'Bảng tuần hoàn'],
] as const;
const LABELS = [...OPENS.map(([b]) => b), 'Đồi Mây', 'Cài đặt'];
// The buildings of the home island's start view (its layout's `start` list); the dock and the workshop are outside it.
const BUILDINGS = ['breeding', 'extractor', 'codex', 'market'];

const banner = (page: Page) => page.getByRole('banner');
const extractorOf = (page: Page) => page.getByTestId('extractor');
const questsOf = (page: Page) => page.getByRole('region', { name: 'Nhiệm vụ' });
type Box = { x: number; y: number; width: number; height: number };
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!;

/** What the page draws at a point: 'canvas' when the island gets the pointer there, else the element's tag and class. */
const hitAt = (page: Page, x: number, y: number) => page.evaluate(([px, py]) => {
  const el = document.elementFromPoint(px!, py!);
  return el?.tagName === 'CANVAS' ? 'canvas' : `${el?.tagName.toLowerCase()}.${String(el?.className).slice(0, 50)}`;
}, [x, y]);

/** Expedition trips for the rows: one out (25 minutes left), one back. The collect is refused (NOT_READY). */
async function mockTrips(page: Page) {
  const state = { on: false };
  await page.route('**/api/expeditions', async (route) => {
    if (!state.on || route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = (await res.json()) as { places: { id: string }[]; trips: unknown[] };
    const [a, b] = [body.places[0]!.id, body.places[1]?.id ?? body.places[0]!.id];
    body.trips = [
      { id: 'trp-out', placeId: a, chemicalId: 'h2', status: 'running', startedAt: iso(-5 * MIN), readyAt: iso(25 * MIN), result: [] },
      { id: 'trp-back', placeId: b, chemicalId: 'o2', status: 'running', startedAt: iso(-20 * MIN), readyAt: iso(-MIN), result: [] },
    ];
    await route.fulfill({ response: res, json: body });
  });
  await page.route('**/api/expeditions/*/collect', (route) =>
    route.fulfill({ status: 409, json: { error: { code: 'NOT_READY', message: 'not ready' } } }));
  return state;
}

/**
 * Workshop jobs for the rows (by default jobsFull: one running, one done); the collect gives 1 Thanh thép. Only /api/workshop is
 * changed: mockWorkshop also rewrites /api/me, which would drop the mocked breeding sessions (route.fetch skips them).
 */
async function mockJobs(page: Page, jobs: () => unknown[] = jobsFull) {
  const state = { on: false };
  await page.route('**/api/workshop', async (route) => {
    if (!state.on || route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = (await res.json()) as { jobs: unknown[] };
    body.jobs = jobs();
    await route.fulfill({ response: res, json: body });
  });
  await page.route('**/api/workshop/jobs/*/collect', (route) => route.fulfill({ json: { product: { productId: 'steel', count: 1 } } }));
  return state;
}

/**
 * How much of the screen the HUD plates cover (every kit panel and notice, sampled every 2 px), and the tallest
 * full-width band of screen rows that no plate touches (where the island shows), both as shares of the screen.
 */
const coverage = (page: Page) => page.evaluate(() => {
  // The fan's label plates wait transparent behind the closed command button: not part of the HUD at rest.
  const plates = Array.from(document.querySelectorAll('.hud-panel, .hud-note')).filter((e) => !e.closest('.hud-fan')).map((e) => e.getBoundingClientRect())
    .filter((r) => r.width > 0 && r.height > 0);
  const step = 2;
  let covered = 0;
  let total = 0;
  let run = 0;
  let band = 0;
  for (let y = 1; y < innerHeight; y += step) {
    let any = false;
    for (let x = 1; x < innerWidth; x += step) {
      total++;
      if (plates.some((r) => x >= r.left && x < r.right && y >= r.top && y < r.bottom)) { covered++; any = true; }
    }
    run = any ? 0 : run + 1;
    band = Math.max(band, run);
  }
  return { area: Math.round((covered / total) * 1000) / 10, band: Math.round(((band * step) / innerHeight) * 1000) / 10 };
});

/** The quests answer 3 s late: a cold load, where the start view is computed before the quest panel has drawn. */
async function holdQuests(page: Page) {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/quests', async (route) => {
    await pending;
    await route.fallback();
  });
  return release;
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

/** Every rectangle in `rects` keeps clear of every other one (0.5 px tolerance). */
const apart = (a: Box, b: Box) => a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5 || a.y + a.height <= b.y + 0.5 || b.y + b.height <= a.y + 0.5;

/** Press and drag on the island (a drag, not a click, so no building opens): the pointer goes down at (x, y). */
async function dragFrom(page: Page, x: number, y: number) {
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 60, y + 20, { steps: 4 });
  await page.mouse.up();
}

for (const size of [DESKTOP, WIDE]) {
  test(`HUD at ${size.name}: no game name, the player plate top left; the command button opens and closes the bar of 9; pips; the island keeps the pointer around it`, async ({ page }) => {
    const brd = await mockBreeding(page);
    brd.sessions = sessionsMix;
    await newPlayer(page, size, 'hudfan');
    await expect(page.getByText('CHEMIMON', { exact: true })).toHaveCount(0);
    const plate = await box(banner(page));
    expect(plate.x, 'plate left').toBeLessThan(40);
    expect(plate.y, 'plate top').toBeLessThan(40);
    await expect(banner(page).getByRole('button')).toHaveCount(0);

    const cmd = menuButton(page);
    await expect(cmd).toHaveAccessibleName('Mở menu');
    await expect(cmd).toHaveAttribute('aria-expanded', 'false');
    // One session is ready to harvest: the closed button shows the total.
    await expect(cmd).toHaveAccessibleDescription('1');
    const c = await box(cmd);
    expect(c.x + c.width, 'command button at the right').toBeGreaterThan(size.width - 100);
    expect(c.y + c.height, 'command button at the bottom').toBeGreaterThan(size.height - 100);
    expect(c.width, 'command button size').toBeGreaterThanOrEqual(96);
    await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
    // The island takes the pointer at the button's corner (outside its circle) and where the closed fan waits.
    expect(await hitAt(page, c.x + 3, c.y + c.height - 3), 'corner of the command button').toBe('canvas');
    expect(await hitAt(page, c.x - 30, c.y + 12), 'beside the closed fan').toBe('canvas');

    await cmd.click();
    await expect(cmd).toHaveAccessibleName('Đóng menu');
    await expect(cmd).toHaveAttribute('aria-expanded', 'true');
    const fan = page.locator('.hud-fan');
    await expect(fan.getByRole('button', { name: 'Lai tạo', exact: true })).toBeFocused();
    await expect(fan.getByRole('button', { name: 'Lai tạo', exact: true })).toHaveAccessibleDescription('1');
    await expect(fan.getByRole('button', { name: 'Xưởng', exact: true })).toHaveAccessibleDescription('');
    // The 9 items, in order, each a 48 px target or more, on screen, and no item or label plate overlaps another item's.
    const buttons = await fan.getByRole('button').all();
    expect(await Promise.all(buttons.map((b) => b.evaluate((e) => e.querySelector('.hud-fan-label')!.textContent)))).toEqual(LABELS);
    const rects: { name: string; button: Box; label: Box }[] = [];
    for (const [i, b] of buttons.entries()) {
      const bb = await box(b);
      const lb = await box(b.locator('.hud-fan-label'));
      expect(bb.width, `${LABELS[i]} size`).toBeGreaterThanOrEqual(48);
      for (const r of [bb, lb]) {
        expect(r.x, `${LABELS[i]} left`).toBeGreaterThanOrEqual(0);
        expect(r.y, `${LABELS[i]} top`).toBeGreaterThanOrEqual(0);
        expect(r.x + r.width, `${LABELS[i]} right`).toBeLessThanOrEqual(size.width);
        expect(r.y + r.height, `${LABELS[i]} bottom`).toBeLessThanOrEqual(size.height);
      }
      rects.push({ name: LABELS[i]!, button: bb, label: lb });
    }
    // One horizontal row, left to right in menu order, left of the command button: the round faces share one centre
    // line, level with the command button's centre; no button (with its label plate) overlaps another.
    const faces = await Promise.all(buttons.map((b) => box(b.locator('.hud-fan-face'))));
    const cy = c.y + c.height / 2;
    for (const [i, f] of faces.entries()) {
      expect(Math.abs(f.y + f.height / 2 - cy), `${LABELS[i]} level with the command button`).toBeLessThanOrEqual(2);
      expect(rects[i]!.label.y, `${LABELS[i]} label under its button`).toBeGreaterThanOrEqual(f.y + f.height);
    }
    expect(rects.at(-1)!.button.x + rects.at(-1)!.button.width, 'the row ends left of the command button').toBeLessThanOrEqual(c.x);
    for (const [i, a] of rects.entries()) {
      if (i > 0) expect(a.button.x, `${a.name} right of ${rects[i - 1]!.name}`).toBeGreaterThan(rects[i - 1]!.button.x);
      for (const b of rects.slice(i + 1)) expect(apart(a.button, b.button), `${a.name} and ${b.name} overlap`).toBe(true);
    }
    await expectNoSideScroll(page, `fan open ${size.name}`);
    // The right column steps back while the fan is open.
    for (const slot of ['.hud-slot-ext', '.hud-slot-quests']) await expect(page.locator(slot)).toHaveAttribute('inert', '');
    // Arrow keys move between the items.
    await page.keyboard.press('ArrowDown');
    await expect(fan.getByRole('button', { name: 'Chợ', exact: true })).toBeFocused();
    await page.keyboard.press('End');
    await expect(fan.getByRole('button', { name: 'Cài đặt', exact: true })).toBeFocused();
    // Escape closes and gives focus back.
    await page.keyboard.press('Escape');
    await expect(cmd).toHaveAttribute('aria-expanded', 'false');
    await expect(cmd).toBeFocused();
    for (const slot of ['.hud-slot-ext', '.hud-slot-quests']) await expect(page.locator(slot)).not.toHaveAttribute('inert');
    // A press on the island closes it.
    await cmd.click();
    await expect(cmd).toHaveAttribute('aria-expanded', 'true');
    await dragFrom(page, size.width * 0.45, size.height * 0.3);
    await expect(cmd).toHaveAttribute('aria-expanded', 'false');
    // The X closes it.
    await cmd.click();
    await cmd.click();
    await expect(cmd).toHaveAttribute('aria-expanded', 'false');
    await keyboardFocus(page, cmd);
    await expectFocusRing(cmd, 'command button');
  });
}

test('the game screen never scrolls: a HUD piece that sticks out past the right or bottom edge is clipped, with the fan closed and open', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'hudclip');
  // What a stray animation frame, a rounding pixel or a long label would do: 3 px past the right edge, 3 px below the foot.
  const pageSize = () => page.evaluate(() => {
    const d = document.documentElement;
    return { w: d.scrollWidth - window.innerWidth, h: d.scrollHeight - window.innerHeight, x: window.scrollX, y: window.scrollY };
  });
  for (const host of ['.hud-area', '.hud-cmd-wrap']) {
    await page.evaluate((sel) => {
      const el = document.createElement('div');
      el.dataset.stray = '';
      el.style.cssText = 'position:absolute;right:-300px;bottom:-300px;width:10px;height:10px';
      document.querySelector(sel)!.appendChild(el);
    }, host);
  }
  expect(await pageSize(), 'fan closed').toEqual({ w: 0, h: 0, x: 0, y: 0 });
  await menuButton(page).click();
  await expect(menuButton(page)).toHaveAttribute('aria-expanded', 'true');
  expect(await pageSize(), 'fan open').toEqual({ w: 0, h: 0, x: 0, y: 0 });
  // Nothing can scroll the screen from script either (a focus moving to a clipped piece would).
  await page.evaluate(() => (document.querySelector('[data-stray]') as HTMLElement).scrollIntoView());
  expect(await pageSize(), 'after scrollIntoView').toEqual({ w: 0, h: 0, x: 0, y: 0 });
  const root = await page.evaluate(() => {
    const r = document.querySelector('[data-testid="island"]')!.parentElement!;
    return { top: r.scrollTop, left: r.scrollLeft };
  });
  expect(root, 'the game root did not scroll').toEqual({ top: 0, left: 0 });
});

test('each of the 7 rooms opens from the fan and gives focus back to the command button; Cài đặt opens the settings; Đăng xuất there logs out', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'hudnav');
  for (const [button, dialog] of OPENS) {
    await openFromMenu(page, button);
    const room = page.getByRole('dialog', { name: dialog });
    await expect(room, `${button} opens ${dialog}`).toBeVisible();
    await room.getByRole('button', { name: 'Đóng' }).first().click();
    await expect(room).toHaveCount(0);
    // Bến khai thác is the old sheet (not a RoomShell room): it moves no focus, so only the rooms are checked.
    if (dialog !== 'Bến khai thác') await expect(menuButton(page), `focus after ${dialog}`).toBeFocused();
  }
  await openFromMenu(page, 'Cài đặt');
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await expect(settings).toHaveAttribute('aria-modal', 'true');
  await expect(settings.getByRole('button', { name: 'Đóng' })).toBeFocused();
  await expectTouchTargets(settings, 'settings');
  await expectNoSideScroll(page, 'settings');
  await page.keyboard.press('Escape');
  await expect(settings).toHaveCount(0);
  await expect(menuButton(page)).toBeFocused();
  await openFromMenu(page, 'Cài đặt');
  await settings.getByRole('button', { name: 'Đăng xuất' }).click();
  await expect(page.getByRole('tab', { name: 'Đăng nhập' })).toBeVisible();
});

test('extractor: the tile claims the chosen element; the quest panel collapses and opens with its count', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'hudext');
  const extractor = extractorOf(page);
  await extractor.getByLabel('Nguyên tố').selectOption('al');
  const claimed = page.waitForResponse((r) => r.url().includes('/api/extractor') && r.request().method() === 'POST');
  await extractor.getByRole('button', { name: 'Nhận', exact: true }).click();
  expect((await claimed).status()).toBeLessThan(300);
  await expect.poll(async () => {
    const me = (await (await page.request.get('/api/me')).json()) as { inventory: { chemicalId: string; count: number }[] };
    return me.inventory.find((i) => i.chemicalId === 'al')?.count ?? 0;
  }).toBe(1);

  const quests = questsOf(page);
  const toggle = quests.getByRole('button', { name: /Nhiệm vụ/ });
  await expect(quests.getByLabel('Đã xong')).toHaveText(/^\d+\/19$/);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(quests.locator('[data-testid^="quest-"]')).toHaveCount(3);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(quests.locator('[data-testid^="quest-"]')).toHaveCount(0);
  await toggle.click();
  await expect(quests.locator('[data-testid^="quest-"]')).toHaveCount(3);
  await keyboardFocus(page, toggle);
  await expectFocusRing(toggle, 'quest toggle');
});

for (const size of [DESKTOP]) {
  test(`running sessions at ${size.name}: the ready row harvests from the island; the running one waits`, async ({ page }) => {
    const brd = await mockBreeding(page);
    brd.sessions = sessionsMix;
    await newPlayer(page, size, 'hudses');
    const list = page.getByRole('region', { name: 'Máy đang chạy' });
    const rows = list.getByTestId('session');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toHaveAttribute('data-state', 'running');
    await expect(rows.nth(0).getByRole('button', { name: 'Thu hoạch' })).toBeDisabled();
    await expect(rows.nth(1)).toHaveAttribute('data-state', 'done');
    await expect(rows.nth(1)).toContainText('Xong');
    await expectNoSideScroll(page, `sessions ${size.name}`);
    await rows.nth(1).getByRole('button', { name: 'Thu hoạch' }).click();
    const result = page.getByRole('dialog', { name: 'Kết quả' });
    await expect(result).toBeVisible();
    await result.getByRole('button', { name: 'Đóng' }).click();
    await expect(rows).toHaveCount(1);
  });
}

for (const size of [DESKTOP, WIDE]) {
  test(`start view at ${size.name}, quests loading late: the quest slot already has its size; no HUD plate covers a building; the island drags from a gap between HUD plates`, async ({ page }) => {
    test.setTimeout(120_000);
    await newPlayer(page, size, 'hudcam');
    const releaseQuests = await holdQuests(page);
    const slot = page.locator('.hud-slot-quests');
    try {
      await page.goto(gameUrl('e2e=1'));
      await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
      await expect(slot).toHaveAttribute('data-pending', 'true');
      expect((await box(slot)).height, 'quest slot height while the quests load').toBeGreaterThanOrEqual(280);
    } finally {
      releaseQuests();
    }
    await openIsland(page, STARTERS_ON_ISLAND, true);
    await expect(slot).not.toHaveAttribute('data-pending');
    // The panel's first state: open.
    await expect(questsOf(page).getByRole('button', { name: /Nhiệm vụ/ })).toHaveAttribute('aria-expanded', 'true');
    const c = await coverage(page);
    console.log(`HUD coverage at rest, ${size.name}: plates ${c.area} % of the screen, island band ${c.band} % of the height`);
    const canvas = await box(page.getByTestId('island').locator('canvas'));
    for (const b of BUILDINGS) {
      const p = await islandProbe(page, (pr: Probe, n: string) => pr.screenOf(n, 1.5), `building-${b}`);
      expect(p, `building-${b} is drawn`).not.toBeNull();
      expect(await hitAt(page, canvas.x + p!.x, canvas.y + p!.y), `building-${b} sign point`).toBe('canvas');
    }
    // The 8 px gap between the extractor tile and the quest panel belongs to the island.
    const ext = await box(extractorOf(page));
    const gap = { x: ext.x + ext.width / 2, y: ext.y + ext.height + 4 };
    expect(await hitAt(page, gap.x, gap.y), 'gap under the extractor').toBe('canvas');
    const before = await islandProbe(page, (pr: Probe) => pr.camera().target);
    await page.mouse.move(gap.x, gap.y);
    await page.mouse.down();
    await page.mouse.move(gap.x - size.width * 0.3, gap.y + 60, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const after = await islandProbe(page, (pr: Probe) => pr.camera().target);
    expect(Math.hypot(after.x - before.x, after.z - before.z), 'the drag moved the camera').toBeGreaterThan(0.5);
  });
}

/* ---------- Screenshots (@shots, `pnpm e2e:shots`) ---------- */

const SHOT = { animations: 'disabled', caret: 'hide' } as const;

/** Fonts decoded and two frames drawn, then the shot (whole viewport, or one HUD piece). */
async function shot(page: Page, name: string, el?: Locator) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  if (el) {
    const b = await box(el);
    const pad = 12;
    const vp = page.viewportSize()!;
    const x = Math.max(0, b.x - pad);
    const y = Math.max(0, b.y - pad);
    await page.screenshot({ ...SHOT, path: `${OUT}${name}.png`, clip: { x, y, width: Math.min(vp.width - x, b.width + 2 * pad), height: Math.min(vp.height - y, b.height + 2 * pad) } });
  } else {
    await page.screenshot({ ...SHOT, path: `${OUT}${name}.png` });
  }
}

/** The extractor waiting: /api/me answers with a claim 47 s away (the other mocks are off then). */
async function mockWait(page: Page) {
  const state = { on: false };
  await page.route('**/api/me', async (route) => {
    if (!state.on) return route.fallback();
    const res = await route.fetch();
    const me = (await res.json()) as { extractor: { nextClaimAt: string | null } };
    me.extractor.nextClaimAt = iso(47_000);
    await route.fulfill({ response: res, json: me });
  });
  return state;
}

/**
 * At rest (the fan closed), the fan open, an item hovered, the settings panel, quests closed, the running rows, a result
 * and an error, the extractor waiting, keyboard focus on the command button.
 */
async function shootHud(page: Page, size: Size) {
  // About 13 shots on the island under the software renderer: twice the usual screenshot budget.
  test.setTimeout(240_000);
  const brd = await mockBreeding(page);
  const ws = await mockJobs(page);
  const trips = await mockTrips(page);
  const wait = await mockWait(page);
  await newPlayer(page, size, 'hudss');
  await openIsland(page, STARTERS_ON_ISLAND);
  await shot(page, `hud-${size.name}-rest`);
  const toggle = questsOf(page).getByRole('button', { name: /Nhiệm vụ/ });
  // The other state of the quest panel: closed.
  await toggle.click();
  await shot(page, `hud-${size.name}-quests-closed`);
  await toggle.click();

  // Running: two sessions (one ready), two jobs (one done), two trips (one back).
  brd.sessions = sessionsMix;
  ws.on = true;
  trips.on = true;
  await openIsland(page, STARTERS_ON_ISLAND, true);
  const runs = page.locator('.hud-slot-runs');
  await expect(runs.getByTestId('session')).toHaveCount(2);
  await expect(runs.getByTestId('job')).toHaveCount(2);
  await expect(runs.getByTestId('trip')).toHaveCount(2);
  await shot(page, `hud-${size.name}-running`);
  await shot(page, `hud-${size.name}-rows`, runs);
  // A job collected (mocked: 1 Thanh thép) shows its result; the back trip's collect is refused (an error line).
  await runs.getByTestId('job').getByRole('button', { name: 'Nhận' }).click();
  await expect(runs.getByTestId('job-result')).toBeVisible();
  await runs.getByTestId('trip').getByRole('button', { name: 'Nhận' }).click();
  await expect(runs.getByRole('status').filter({ hasText: 'Chuyến chưa xong.' })).toBeVisible();
  await shot(page, `hud-${size.name}-result`, runs);

  // The extractor waiting for its next claim, with the quest panel under it.
  brd.sessions = null;
  ws.on = false;
  trips.on = false;
  wait.on = true;
  await openIsland(page, STARTERS_ON_ISLAND, true);
  await expect(extractorOf(page).getByRole('button', { name: /Chờ \d+s/ })).toBeDisabled();
  await shot(page, `hud-${size.name}-extractor-wait`, page.locator('.hud-slot-ext'));
  wait.on = false;

  // The fan: closed with the ready total, open, an item hovered (pips on Lai tạo and Xưởng), then the settings panel.
  brd.sessions = sessionsMix;
  ws.on = true;
  await openIsland(page, STARTERS_ON_ISLAND, true);
  await expect(menuButton(page)).toHaveAccessibleDescription('2');
  await shot(page, `hud-${size.name}-fan-closed`);
  await menuButton(page).click();
  await page.mouse.move(size.width / 2, size.height / 2);
  await shot(page, `hud-${size.name}-fan-open`);
  await page.locator('.hud-fan').getByRole('button', { name: 'Xưởng', exact: true }).hover();
  await shot(page, `hud-${size.name}-fan-hover`);
  await page.locator('.hud-fan').getByRole('button', { name: 'Cài đặt', exact: true }).click();
  const settings = page.getByRole('dialog', { name: 'Cài đặt' });
  await expect(settings).toBeVisible();
  await shot(page, `hud-${size.name}-settings`);
  await settings.getByRole('button', { name: 'Đóng' }).click();

  // Keyboard focus on the command button: the lime ring.
  await keyboardFocus(page, menuButton(page));
  await shot(page, `hud-${size.name}-focus`, page.locator('.hud-cmd-slot'));
}

test('HUD at 1280x720: also the trip rows inside the old Bến khai thác dialog', SHOTS, async ({ page }) => {
  await shootHud(page, DESKTOP);
  const trips = await mockTrips(page);
  trips.on = true;
  await openIsland(page, STARTERS_ON_ISLAND, true);
  await openFromMenu(page, 'Khai thác');
  const dock = page.getByRole('dialog', { name: 'Bến khai thác' });
  await expect(dock.getByTestId('trip')).toHaveCount(2);
  await shot(page, 'hud-1280x720-dock');
});

test('HUD at 1920x1080', SHOTS, async ({ page }) => {
  await shootHud(page, WIDE);
});
