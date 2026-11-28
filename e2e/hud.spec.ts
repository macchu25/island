import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  DESKTOP, MIN, OUT, PHONE, SHORT, SHOTS, WIDE, expectFocusRing, expectNoSideScroll, expectTouchTargets, iso, jobsFull, jobsOne,
  keyboardFocus, mockBreeding, newPlayer, sessionsMix, shotTimeouts, type Size,
} from './helpers/rooms';
import { gameUrl } from './helpers/game';
import { islandProbe, openIsland, type Probe } from './probe';

/**
 * The island HUD in style 4: the top bar (brand, name, Xu, the navigation; a bottom dock on phones), the extractor
 * tile, the quest panel and the running lists. Real data for a fresh player, mocked running sessions, workshop jobs and
 * expedition trips for the rows (the harvest and the collects are mocked, so no real discovery is claimed).
 * Assertion tests guard behaviour and layout; the @shots tests write test-results/rooms/hud-*.png for people to look at.
 */
shotTimeouts();

/** Each top-bar button, in order, and the dialog it opens ("Đăng xuất" logs out). */
const OPENS = [
  ['Lai tạo', 'Phòng lai tạo'],
  ['Chợ', 'Chợ'],
  ['Khai thác', 'Bến khai thác'],
  ['Xưởng', 'Xưởng chế tạo'],
  ['Thí nghiệm', 'Phòng thí nghiệm'],
  ['Codex', 'Codex'],
  ['Bảng tuần hoàn', 'Bảng tuần hoàn'],
] as const;
const LABELS = [...OPENS.map(([b]) => b), 'Đăng xuất'];
const BUILDINGS = ['breeding', 'extractor', 'codex', 'market', 'dock', 'workshop'];

const banner = (page: Page) => page.getByRole('banner');
const extractorOf = (page: Page) => page.getByTestId('extractor');
const questsOf = (page: Page) => page.getByRole('region', { name: 'Nhiệm vụ' });
const box = async (l: Locator) => (await l.boundingBox())!;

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
  const plates = Array.from(document.querySelectorAll('.hud-panel, .hud-note')).map((e) => e.getBoundingClientRect())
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
async function slowQuests(page: Page) {
  await page.route('**/api/quests', async (route) => {
    await new Promise((r) => setTimeout(r, 3_000));
    await route.fallback();
  });
}

/* ---------- Assertions (part of `pnpm e2e`) ---------- */

for (const size of [DESKTOP, PHONE]) {
  test(`top bar at ${size.name}: the 8 buttons in order open their rooms; 48 px targets; no sideways scroll; Đăng xuất logs out`, async ({ page }) => {
    await newPlayer(page, size, 'hudnav');
    const bar = banner(page);
    await expect(bar.getByRole('button')).toHaveText(LABELS);
    await expectTouchTargets(page.locator('body'), `HUD ${size.name}`);
    expect((await box(extractorOf(page).getByLabel('Nguyên tố'))).height, 'element chooser height').toBeGreaterThanOrEqual(47.5);
    await expectNoSideScroll(page, `HUD ${size.name}`);
    // The buttons sit inside the screen and never overlap each other.
    const boxes = await Promise.all(LABELS.map((n) => box(bar.getByRole('button', { name: n, exact: true }))));
    for (const [i, b] of boxes.entries()) {
      expect(b.x, `${LABELS[i]} left`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${LABELS[i]} right`).toBeLessThanOrEqual(size.width);
      expect(b.y + b.height, `${LABELS[i]} bottom`).toBeLessThanOrEqual(size.height);
      for (const c of boxes.slice(i + 1)) {
        const apart = b.x + b.width <= c.x + 0.5 || c.x + c.width <= b.x + 0.5 || b.y + b.height <= c.y + 0.5 || c.y + c.height <= b.y + 0.5;
        expect(apart, `${LABELS[i]} overlaps another button`).toBe(true);
      }
    }
    if (size === PHONE) {
      // Phone: the navigation is a dock at the bottom; the bar keeps the brand, the name and Xu.
      const dock = await box(bar.getByRole('navigation'));
      expect(dock.y + dock.height, 'dock at the bottom').toBeGreaterThan(size.height - 24);
      expect(dock.x).toBeGreaterThanOrEqual(0);
      expect(dock.x + dock.width).toBeLessThanOrEqual(size.width);
    }
    for (const [button, dialog] of OPENS) {
      await bar.getByRole('button', { name: button, exact: true }).click();
      const room = page.getByRole('dialog', { name: dialog });
      await expect(room, `${button} opens ${dialog}`).toBeVisible();
      await room.getByRole('button', { name: 'Đóng' }).first().click();
      await expect(room).toHaveCount(0);
    }
    await bar.getByRole('button', { name: 'Đăng xuất', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Đăng nhập' })).toBeVisible();
  });
}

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

for (const size of [DESKTOP, PHONE]) {
  test(`running sessions at ${size.name}: the ready row harvests from the island; the running one waits; rows clear the extractor and the dock`, async ({ page }) => {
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
    if (size === PHONE) {
      const dock = await box(banner(page).getByRole('navigation'));
      const l = await box(list);
      const ext = await box(extractorOf(page));
      // Phone, bottom up: the dock, the extractor, then the running lists.
      expect(ext.y + ext.height, 'the extractor ends above the dock').toBeLessThanOrEqual(dock.y);
      expect(l.y + l.height, 'the list ends above the extractor').toBeLessThanOrEqual(ext.y);
    }
    await expectNoSideScroll(page, `sessions ${size.name}`);
    await rows.nth(1).getByRole('button', { name: 'Thu hoạch' }).click();
    const result = page.getByRole('dialog', { name: 'Kết quả' });
    await expect(result).toBeVisible();
    await result.getByRole('button', { name: 'Đóng' }).click();
    await expect(rows).toHaveCount(1);
  });
}

for (const size of [DESKTOP, PHONE]) {
  test(`start view at ${size.name}, quests loading late: the quest slot already has its size; no HUD plate covers a building; the island drags from a gap between HUD plates`, async ({ page }) => {
    test.setTimeout(120_000);
    await newPlayer(page, size, 'hudcam');
    await slowQuests(page);
    // While the quests load (the start view is computed then), the empty quest slot already holds the panel's first size.
    await page.goto(gameUrl('e2e=1'));
    await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
    const slot = page.locator('.hud-slot-quests');
    await expect(slot).toHaveAttribute('data-pending', 'true');
    expect((await box(slot)).height, 'quest slot height while the quests load').toBeGreaterThanOrEqual(size === PHONE ? 56 : 280);
    await openIsland(page, 6, true);
    await expect(slot).not.toHaveAttribute('data-pending');
    // The panel's first state: open from 640 px, closed on a phone.
    await expect(questsOf(page).getByRole('button', { name: /Nhiệm vụ/ })).toHaveAttribute('aria-expanded', size === PHONE ? 'false' : 'true');
    if (size === PHONE) {
      const c = await coverage(page);
      console.log(`HUD coverage at rest, ${size.name}: plates ${c.area} % of the screen, island band ${c.band} % of the height`);
      expect(c.band, 'the island keeps at least 45 % of the screen height').toBeGreaterThanOrEqual(45);
    }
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

test('390x844 with 3 running rows: one line each, the time whole, 48 px buttons; the HUD coverage is reported', async ({ page }) => {
  const brd = await mockBreeding(page);
  brd.sessions = sessionsMix;
  const jobs = await mockJobs(page, jobsOne);
  jobs.on = true;
  await newPlayer(page, PHONE, 'hudcov');
  const runs = page.locator('.hud-slot-runs');
  const rows = runs.locator('[data-testid="session"], [data-testid="job"]');
  await expect(rows).toHaveCount(3);
  for (const row of await rows.all()) {
    expect((await box(row)).height, 'one-line row').toBeLessThanOrEqual(60);
    for (const b of await row.getByRole('button').all()) expect((await box(b)).height).toBeGreaterThanOrEqual(47.5);
  }
  // The job's time stays whole after the cut, and the row still reads the whole sentence.
  const job = runs.getByTestId('job');
  await expect(job).toContainText(/^Đang làm .+, còn 25 phút$/);
  const left = job.getByText(/^còn /);
  const lb = await box(left);
  expect(lb.x + lb.width, 'the time is inside its row').toBeLessThanOrEqual((await box(job)).x + (await box(job)).width);
  const c = await coverage(page);
  console.log(`HUD coverage with 3 rows, 390x844: plates ${c.area} % of the screen, island band ${c.band} % of the height`);
  await expectNoSideScroll(page, '3 rows');
});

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

/** At rest, quests closed, the running rows, a result and an error, the extractor waiting, keyboard focus on the bar. */
async function shootHud(page: Page, size: Size) {
  const brd = await mockBreeding(page);
  const ws = await mockJobs(page);
  const trips = await mockTrips(page);
  const wait = await mockWait(page);
  await newPlayer(page, size, 'hudss');
  await openIsland(page, 6);
  await shot(page, `hud-${size.name}-rest`);
  const toggle = questsOf(page).getByRole('button', { name: /Nhiệm vụ/ });
  // The other state of the quest panel: closed from 640 px, open on a phone (where it starts closed).
  await toggle.click();
  await shot(page, `hud-${size.name}-quests-${size === PHONE ? 'open' : 'closed'}`);
  await toggle.click();

  // Running: two sessions (one ready), two jobs (one done), two trips (one back).
  brd.sessions = sessionsMix;
  ws.on = true;
  trips.on = true;
  await openIsland(page, 6, true);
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
  await openIsland(page, 6, true);
  await expect(extractorOf(page).getByRole('button', { name: /Chờ \d+s/ })).toBeDisabled();
  await shot(page, `hud-${size.name}-extractor-wait`, page.locator('.hud-slot-ext'));
  wait.on = false;

  // Keyboard focus on a top-bar button: the lime ring.
  const codex = banner(page).getByRole('button', { name: 'Codex', exact: true });
  await keyboardFocus(page, codex);
  await shot(page, `hud-${size.name}-focus`, size === PHONE ? banner(page).getByRole('navigation') : banner(page));
}

test('HUD at 1280x720: also the trip rows inside the old Bến khai thác dialog', SHOTS, async ({ page }) => {
  await shootHud(page, DESKTOP);
  const trips = await mockTrips(page);
  trips.on = true;
  await openIsland(page, 6, true);
  await banner(page).getByRole('button', { name: 'Khai thác', exact: true }).click();
  const dock = page.getByRole('dialog', { name: 'Bến khai thác' });
  await expect(dock.getByTestId('trip')).toHaveCount(2);
  await shot(page, 'hud-1280x720-dock');
});

test('HUD at 1280x600', SHOTS, async ({ page }) => {
  await shootHud(page, SHORT);
});

test('HUD at 1920x1080', SHOTS, async ({ page }) => {
  await shootHud(page, WIDE);
});

test('HUD at 390x844', SHOTS, async ({ page }) => {
  await shootHud(page, PHONE);
});
