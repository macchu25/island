import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gameUrl, openFromMenu } from './game';

/**
 * Shared steps of the room specs (rooms-market.spec.ts, rooms-workshop.spec.ts, rooms-labs.spec.ts,
 * rooms-breeding.spec.ts, rooms-codex.spec.ts): a fresh player,
 * opening a room, waiting until a room is fully painted, screenshots into test-results/rooms/, and the mocked API states.
 * Screenshot tests carry the @shots tag: `pnpm e2e:shots` runs only them, `pnpm e2e` leaves them out.
 */
export const OUT = fileURLToPath(new URL('../../test-results/rooms/', import.meta.url));

export const SHOTS = { tag: '@shots' } as const;
/** Per-test budget of a screenshot test: each takes about 8 shots at one viewport size. Assertion tests keep the default. */
export const SHOT_TIMEOUT = 120_000;

/**
 * Per-file hooks of a room spec (call once at the top of the file):
 * - the @shots tests get the screenshot budget;
 * - the mocks are dropped when a test ends. A mock that rewrites a real answer (`route.fetch()`, then `fulfill`) can
 *   still be in flight then: the last click of a test often makes the app ask /api/me again. Without this, the
 *   handler goes on after the test's requests are disposed, throws, and fails a test whose assertions all passed.
 */
export function shotTimeouts() {
  test.beforeEach(({}, info) => {
    if (info.tags.includes(SHOTS.tag)) info.setTimeout(SHOT_TIMEOUT);
  });
  test.afterEach(async ({ page }) => {
    await page.unrouteAll({ behavior: 'ignoreErrors' });
  });
}

export interface Size {
  name: string;
  width: number;
  height: number;
}
export const DESKTOP: Size = { name: '1280x720', width: 1280, height: 720 };
export const SHORT: Size = { name: '1280x600', width: 1280, height: 600 };
export const WIDE: Size = { name: '1920x1080', width: 1920, height: 1080 };
export const PHONE: Size = { name: '390x844', width: 390, height: 844 };

export const MIN = 60_000;
export const HOUR = 3_600_000;
/** A time this far from now, as the API writes it. Mocked times are relative to when the mock answers. */
export const iso = (ms: number) => new Date(Date.now() + ms).toISOString();

export type Room = 'market' | 'workshop' | 'labs' | 'breeding' | 'codex' | 'table';
/** Each room's dialog name, its button in the fan and the folder of its scene pictures (the two archive rooms share one). */
const ROOMS = {
  market: { dialog: 'Chợ', opener: 'Chợ', scene: 'market' },
  workshop: { dialog: 'Xưởng chế tạo', opener: 'Xưởng', scene: 'workshop' },
  labs: { dialog: 'Phòng thí nghiệm', opener: 'Thí nghiệm', scene: 'labs' },
  breeding: { dialog: 'Phòng lai tạo', opener: 'Lai tạo', scene: 'breeding' },
  codex: { dialog: 'Codex', opener: 'Codex', scene: 'codex' },
  table: { dialog: 'Bảng tuần hoàn', opener: 'Bảng tuần hoàn', scene: 'codex' },
} as const;

/**
 * Register a fresh player through the API (the page shares the session cookie), then open the island at this size.
 * The island stops drawing while a room is open (PauseBehindRooms), so room shots do not wait on WebGL frames.
 * Motion is reduced unless a test turns it back on.
 */
export async function newPlayer(page: Page, size: Size, prefix: string) {
  mkdirSync(OUT, { recursive: true });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
  const reg = await page.request.post('/api/auth/register', {
    data: { email: `${prefix}-${suffix}@example.com`, displayName: `${prefix}_${suffix}`.slice(0, 20), password: 'password123' },
  });
  expect(reg.status()).toBe(201);
  await page.setViewportSize({ width: size.width, height: size.height });
  await page.goto(gameUrl());
  await expect(page.getByRole('banner').getByLabel('Số Xu')).toHaveText('200 Xu', { timeout: 20_000 });
}

export const roomDialog = (page: Page, room: Room) => page.getByRole('dialog', { name: ROOMS[room].dialog });

/** Open the room from the command button's fan (it stays open if it already is). */
export async function openRoom(page: Page, room: Room): Promise<Locator> {
  const dialog = roomDialog(page, room);
  if (await dialog.count() === 0) await openFromMenu(page, ROOMS[room].opener);
  await expect(dialog).toBeVisible();
  return dialog;
}

/**
 * Close and open the room again. Opening it mounts its queries, which refetch, so a changed mock shows without a page
 * reload. The caller then waits for a fact of the new state.
 */
export async function reopenRoom(page: Page, room: Room): Promise<Locator> {
  const dialog = roomDialog(page, room);
  if (await dialog.count() > 0) {
    await dialog.getByRole('button', { name: 'Đóng' }).click();
    await expect(dialog).toHaveCount(0);
  }
  return openRoom(page, room);
}

/**
 * Wait until the fonts, the scene pictures the open rooms show at this size and every picture in a dialog are decoded,
 * then two frames. The scene pictures are read from the painted styles (the frame's backdrop from 640 px, the phone
 * band below it; a hidden band has no box), so settle never asks for a picture the product did not ask for itself:
 * rooms-lazy.spec.ts counts the product's requests.
 */
export async function settle(page: Page, _room: Room) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    const shown = Array.from(document.querySelectorAll<HTMLElement>('.room-frame, .room-band')).filter((el) => el.getClientRects().length > 0);
    const urls = new Set(shown.flatMap((el) => [...getComputedStyle(el).backgroundImage.matchAll(/url\("?([^")]+)"?\)/g)].map((m) => m[1]!)));
    const pictures = [...urls].map((u) => {
      const i = new Image();
      i.src = u;
      return i.decode().catch(() => undefined);
    });
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('[role="dialog"] img'));
    // A lazy picture out of view never loads, so its decode() never settles: give such a picture 2 s at most.
    const decoded = (i: HTMLImageElement) => {
      const done = i.decode().catch(() => undefined);
      return i.loading === 'lazy' && !i.complete ? Promise.race([done, new Promise((r) => setTimeout(r, 2_000))]) : done;
    };
    await Promise.all([...pictures, ...imgs.map(decoded)]);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

const SHOT = { animations: 'disabled', caret: 'hide' } as const;

export interface ShotOptions {
  /** Part of the viewport only. */
  clip?: { x: number; y: number; width: number; height: number };
  /** 'allow' keeps running animations as they are (the motion-on shots); by default they are finished or stopped. */
  animations?: 'allow' | 'disabled';
}

/** The viewport as the player sees it. */
export async function shoot(page: Page, room: Room, name: string, opts: ShotOptions = {}) {
  await settle(page, room);
  await page.screenshot({ ...SHOT, ...opts, path: `${OUT}${name}.png` });
}

/** Motion on: wait until the room's one-off animations (the slide-in) have finished; looping ones keep running. */
export async function motionSettled(dialog: Locator) {
  await dialog.evaluate((d) => Promise.all(d.getAnimations({ subtree: true })
    .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
    .map((a) => a.finished.catch(() => undefined))));
}

/** How much of the room's scrolling body is hidden below the fold, in px. */
export const hiddenBelow = (dialog: Locator) => dialog.evaluate((d) => {
  const body = Array.from(d.querySelectorAll<HTMLElement>('div')).find((el) => getComputedStyle(el).overflowY === 'auto');
  return body ? body.scrollHeight - body.clientHeight : 0;
});

/* The room is a fixed full-screen layer with its own scrolling body. For a tall shot the layer, the frame and the body
   are let out to their full height for one capture, so the page itself grows and a full-page shot shows every row. */
const TALL_CSS = `
html, body { height: auto !important; overflow: visible !important; }
.room-viewport { position: absolute !important; height: auto !important; min-height: 100vh; }
.room-frame { height: auto !important; min-height: 100vh; overflow: visible !important; }
.room-frame > .overflow-y-auto { flex: none !important; overflow: visible !important; }
`;

/**
 * The whole scrolled body in one picture (`<name>-tall.png`). Only when something is hidden below the fold, unless
 * `always` (then it equals the viewport shot when nothing is hidden).
 */
export async function shootTall(page: Page, room: Room, dialog: Locator, name: string, always = false) {
  if (await hiddenBelow(dialog) <= 0) {
    // Nothing hidden: the viewport shot is the whole body (letting the layers out would drop the vertical centring).
    if (always) await shoot(page, room, `${name}-tall`);
    return;
  }
  const style = await page.addStyleTag({ content: TALL_CSS });
  try {
    await settle(page, room);
    await page.screenshot({ ...SHOT, fullPage: true, path: `${OUT}${name}-tall.png` });
  } finally {
    await style.evaluate((s) => (s as Element).remove());
  }
}

/**
 * One element, close up. The shot is a clip of the viewport around the element's box (after scrolling it into view),
 * so it does not wait for the element to hold still the way an element screenshot does.
 */
export async function shootEl(page: Page, room: Room, el: Locator, name: string, opts: Pick<ShotOptions, 'animations'> = {}) {
  await el.scrollIntoViewIfNeeded();
  await settle(page, room);
  const box = (await el.boundingBox())!;
  const vp = page.viewportSize()!;
  const x = Math.max(0, Math.floor(box.x));
  const y = Math.max(0, Math.floor(box.y));
  const clip = { x, y, width: Math.min(vp.width, Math.ceil(box.x + box.width)) - x, height: Math.min(vp.height, Math.ceil(box.y + box.height)) - y };
  await page.screenshot({ ...SHOT, ...opts, clip, path: `${OUT}${name}.png` });
}

/* ---------- Checks that a picture cannot hide ---------- */

/** No sideways scroll: nothing in the page reaches past the right edge. */
export async function expectNoSideScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => {
    const wide = Array.from(document.querySelectorAll<HTMLElement>('body *'))
      .filter((el) => el.getBoundingClientRect().right > window.innerWidth + 0.5)
      .filter((el) => !(el.parentElement && el.parentElement.getBoundingClientRect().right > window.innerWidth + 0.5));
    return {
      px: document.documentElement.scrollWidth - window.innerWidth,
      offenders: wide.slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}`),
    };
  });
  expect(overflow.px, `sideways scroll, ${label}: ${overflow.offenders.join(' | ')}`).toBeLessThanOrEqual(0);
}

/** Every button in the room is at least 48 px tall. */
export async function expectTouchTargets(dialog: Locator, label: string) {
  const small = await dialog.evaluate((d) => Array.from(d.querySelectorAll('button'))
    .map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent, h: b.getBoundingClientRect().height }))
    .filter((b) => b.h < 47.5));
  expect(small, `controls under 48 px, ${label}`).toEqual([]);
}

/** The focused control draws a visible outline (2 px or more, not "none"). */
export async function expectFocusRing(el: Locator, label: string) {
  await expect(el, label).toBeFocused();
  const ring = await el.evaluate((b) => {
    const s = getComputedStyle(b);
    return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  expect(ring.style, `${label}: outline style`).not.toBe('none');
  expect(ring.width, `${label}: outline width`).toBeGreaterThanOrEqual(2);
}

/**
 * A disabled button looks exactly as the kit draws it, in this room: the label colour is the kit's --fg-soft as this
 * room resolves it, the plate is the kit's hatch (compared with a kit button made in the same room), and nothing on the
 * way up to the page dims it (effective opacity 1). Run with reduced motion, so the room's slide-in is not mid-fade.
 */
export async function expectKitDisabled(dialog: Locator, button: Locator, label: string) {
  await expect(button, label).toBeDisabled();
  const got = await button.evaluate((b) => {
    const frame = b.closest('.room-frame')!;
    const probe = document.createElement('button');
    probe.className = 'hud-btn hud-btn--primary';
    probe.disabled = true;
    probe.textContent = 'x';
    frame.appendChild(probe);
    const kit = { color: getComputedStyle(probe).color, plate: getComputedStyle(probe, '::before').backgroundImage };
    const soft = document.createElement('span');
    soft.style.color = 'var(--fg-soft)';
    frame.appendChild(soft);
    const fgSoft = getComputedStyle(soft).color;
    probe.remove();
    soft.remove();
    let opacity = 1;
    for (let el: Element | null = b; el; el = el.parentElement) opacity *= Number(getComputedStyle(el).opacity);
    const s = getComputedStyle(b);
    return { color: s.color, plate: getComputedStyle(b, '::before').backgroundImage, opacity, kit, fgSoft };
  });
  expect(got.color, `${label}: label colour`).toBe(got.fgSoft);
  expect(got.color, `${label}: label colour of a kit button`).toBe(got.kit.color);
  expect(got.plate, `${label}: hatch plate`).toBe(got.kit.plate);
  expect(got.opacity, `${label}: effective opacity`).toBe(1);
}

/** Focus a control from the keyboard (so :focus-visible applies): focus it, step back and forward again. */
export async function keyboardFocus(page: Page, el: Locator) {
  await el.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
}

/* ---------- Mocked API states (page.route, room specs only) ---------- */

/**
 * A route handler that answers from the real response (route.fetch). The page may end (the test finished, the context
 * closed) while it waits; the response is then disposed, and there is nothing left to answer: that is not a failure.
 */
function ended(handler: (route: Route) => Promise<unknown>) {
  return async (route: Route) => {
    try {
      await handler(route);
    } catch (e) {
      if (/has been disposed|Target page, context or browser has been closed|Test ended/.test(String(e))) return;
      throw e;
    }
  };
}

const chemOrder = (id: string, buyer: string, chemicalId: string, count: number, reward: number, line: string, ms = 3 * HOUR + 12 * MIN) =>
  ({ id, templateId: id, buyer, chemicalId, count, reward, line, expiresAt: iso(ms) });

/** Market set A: the longest real line, the longest real buyer, a cooling stall and an empty stall. */
export const stallsA = () => [
  { id: 'food', name: 'Phố ẩm thực', icon: '🍜', order: chemOrder('a1', 'Xưởng bánh snack', 'n2', 3, 15, 'bơm vào túi snack để bánh không ẩm, không nát'), readyAt: null },
  { id: 'factory', name: 'Khu nhà máy', icon: '🏭', order: chemOrder('a2', 'Hợp tác xã nông nghiệp', 'nh3', 1, 50, 'làm phân bón cho ruộng lúa'), readyAt: null },
  { id: 'city', name: 'Dịch vụ thành phố', icon: '🏙️', order: null, readyAt: iso(30 * MIN) },
  { id: 'tech', name: 'Kim hoàn và công nghệ', icon: '💍', order: null, readyAt: null },
];
/** Market set B: the 72-character line, a product order, an expired order, an order the player can fill. */
export const stallsB = () => [
  { id: 'food', name: 'Phố ẩm thực', icon: '🍜', order: chemOrder('b1', 'Quán phở', 'nacl', 4, 15, 'nêm món ăn', 25 * MIN), readyAt: null },
  { id: 'factory', name: 'Khu nhà máy', icon: '🏭', order: chemOrder('b2', 'Xưởng đóng tàu', 'cu2o', 1, 35, 'pha sơn đáy tàu để hà không bám', -MIN), readyAt: null },
  { id: 'city', name: 'Dịch vụ thành phố', icon: '🏙️', order: chemOrder('b3', 'Xưởng bóng đèn', 'ar', 2, 15, 'bơm vào bóng đèn sợi đốt để dây tóc lâu đứt'), readyAt: null },
  { id: 'tech', name: 'Kim hoàn và công nghệ', icon: '💍', order: { id: 'b4', templateId: 'home-solar', buyer: 'Nhà dân', productId: 'solar', count: 1, reward: 75, line: 'lắp lên mái để có điện', expiresAt: iso(2 * HOUR) }, readyAt: null },
];

export interface MarketMock {
  /** The stalls /api/market/orders answers with (a function, so times are fresh); null = the real answer. */
  stalls: (() => unknown[]) | null;
  /** /api/me with a crate of 99 H2 and two products (2 solar panels, 12 extinguishers); false = the real answer. */
  stock: boolean;
}

/** Install the market mocks. Change the returned state, then reopen the room to show it. */
export async function mockMarket(page: Page): Promise<MarketMock> {
  const state: MarketMock = { stalls: null, stock: false };
  await page.route('**/api/market/orders', (route) => (state.stalls ? route.fulfill({ json: { stalls: state.stalls() } }) : route.fallback()));
  await page.route('**/api/me', ended(async (route) => {
    if (!state.stock) return route.fallback();
    const res = await route.fetch();
    const me = (await res.json()) as { inventory: { chemicalId: string; count: number }[]; products: unknown[] };
    me.inventory = me.inventory.map((s) => (s.chemicalId === 'h2' ? { ...s, count: 99 } : s));
    me.products = [{ productId: 'solar', count: 2 }, { productId: 'extinguisher', count: 12 }];
    await route.fulfill({ response: res, json: me });
  }));
  return state;
}

/** Workshop "one": one bay running, one idle. */
export const jobsOne = () => [
  { id: 'm1', productId: 'solar', status: 'running', startedAt: iso(-5 * MIN), readyAt: iso(25 * MIN) },
];
/** Workshop "full": both bays busy, one done ("Nhận"); every "Chế tạo" says "Hết chỗ". */
export const jobsFull = () => [
  ...jobsOne(),
  { id: 'm2', productId: 'steel', status: 'running', startedAt: iso(-20 * MIN), readyAt: iso(-MIN) },
];
/** Five recipes unlocked, four locked; the stock gives enough, short and half-short recipes. */
const UNLOCKED = new Set(['can', 'wire', 'glass', 'roof', 'solar']);
const STOCK: Record<string, number> = { al: 4, cu: 1, sio2: 3, na2o: 0, fe: 2, zn: 1, si: 2, ag: 0 };

export interface WorkshopMock {
  /** The jobs /api/workshop answers with, plus the mocked unlocks and stock; null = the real answers. */
  jobs: (() => unknown[]) | null;
}

/** Install the workshop mocks (the collect call is always mocked: 1 Thanh thép). Change the state, then reopen. */
export async function mockWorkshop(page: Page): Promise<WorkshopMock> {
  const state: WorkshopMock = { jobs: null };
  await page.route('**/api/workshop', ended(async (route) => {
    if (!state.jobs || route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = (await res.json()) as { products: { id: string; unlocked: boolean }[]; jobs: unknown[] };
    body.products = body.products.map((p) => ({ ...p, unlocked: UNLOCKED.has(p.id) }));
    body.jobs = state.jobs();
    await route.fulfill({ response: res, json: body });
  }));
  await page.route('**/api/me', ended(async (route) => {
    if (!state.jobs) return route.fallback();
    const res = await route.fetch();
    const me = (await res.json()) as { inventory: { chemicalId: string; count: number }[] };
    me.inventory = [...me.inventory.filter((s) => !(s.chemicalId in STOCK)), ...Object.entries(STOCK).map(([chemicalId, count]) => ({ chemicalId, count }))];
    await route.fulfill({ response: res, json: me });
  }));
  await page.route('**/api/workshop/jobs/*/collect', (route) => route.fulfill({ json: { product: { productId: 'steel', count: 1 } } }));
  return state;
}

/** Labs "mix": every state twice over. [owned, useful] per item id. */
const LABS_MIX: Record<string, [boolean, boolean]> = {
  furnace: [true, true],
  pressure: [false, true],
  cold: [false, false],
  electrolysis: [false, true],
  'catalyst:Fe': [true, true],
  'catalyst:Pt': [false, true],
  'catalyst:V2O5': [false, false],
  'catalyst:MnO2': [false, false],
};

export interface LabsMock {
  /** /api/labs with the "mix" states (owned, buyable and not usable machines and catalysts); false = the real answer. */
  mix: boolean;
  /** /api/labs/buy answers 409 INSUFFICIENT_COINS (cần 150, có 20) instead of buying; false = the real buy. */
  refuse: boolean;
}

/** Install the labs mocks. Change the returned state, then reopen the room to show it. */
export async function mockLabs(page: Page): Promise<LabsMock> {
  const state: LabsMock = { mix: false, refuse: false };
  await page.route('**/api/labs', ended(async (route) => {
    if (!state.mix || route.request().method() !== 'GET') return route.fallback();
    const res = await route.fetch();
    const body = (await res.json()) as { items: { id: string; owned: boolean; useful: boolean }[] };
    body.items = body.items.map((i) => (LABS_MIX[i.id] ? { ...i, owned: LABS_MIX[i.id]![0], useful: LABS_MIX[i.id]![1] } : i));
    await route.fulfill({ response: res, json: body });
  }));
  await page.route('**/api/labs/buy', (route) => (state.refuse
    ? route.fulfill({ status: 409, json: { error: { code: 'INSUFFICIENT_COINS', message: 'Not enough Xu: need 150, have 20', details: { needed: 150, have: 20 } } } })
    : route.fallback()));
  return state;
}

/** Breeding "incubating": one session running (25 minutes left), one ready to harvest. */
export const sessionsMix = () => [
  {
    id: 'brd-running', status: 'running', inputs: [{ chemicalId: 'h2', count: 2 }, { chemicalId: 'o2', count: 1 }],
    conditions: { temperatureC: 25, pressureAtm: 1, catalyst: 'none', environment: 'air', activation: 'spark' }, readyAt: iso(25 * MIN),
  },
  {
    id: 'brd-ready', status: 'ready', inputs: [{ chemicalId: 'na', count: 2 }, { chemicalId: 'cl2', count: 1 }],
    conditions: { temperatureC: 25, pressureAtm: 1, catalyst: 'none', environment: 'air', activation: 'none' }, readyAt: iso(-MIN),
  },
];
/** What the mocked harvest of "brd-ready" gives: 2 NaCl, a new discovery. */
export const HARVEST = { products: [{ chemicalId: 'nacl', count: 2 }], newDiscoveries: ['nacl'], firstDiscoveries: ['nacl'] };

export interface BreedingMock {
  /** The sessions /api/me answers with (a function, so times are fresh); null = the real ones. */
  sessions: (() => unknown[]) | null;
  /** The balance /api/me answers with; null = the real one. */
  coins: number | null;
  /** /api/me owns every catalog species (counts 1 to 6): the tray with 46 cards. */
  all: boolean;
}

/**
 * Install the breeding mocks. The harvest call is always mocked (HARVEST) and drops the harvested session from the
 * mocked list, so no real First Discovery is claimed (loop.spec.ts owns the one of H2O). Change the state, then reopen.
 */
export async function mockBreeding(page: Page): Promise<BreedingMock> {
  const state: BreedingMock = { sessions: null, coins: null, all: false };
  const collected = new Set<string>();
  let everySpecies: { chemicalId: string; count: number }[] | null = null;
  await page.route('**/api/me', ended(async (route) => {
    if (!state.sessions && state.coins === null && !state.all) return route.fallback();
    const res = await route.fetch();
    const me = (await res.json()) as { coins: number; inventory: unknown[]; sessions: { id: string }[] };
    if (state.sessions) me.sessions = (state.sessions() as { id: string }[]).filter((x) => !collected.has(x.id));
    if (state.coins !== null) me.coins = state.coins;
    if (state.all) {
      everySpecies ??= ((await (await page.request.get('/api/catalog')).json()) as { chemicals: { id: string }[] })
        .chemicals.map((c, i) => ({ chemicalId: c.id, count: 1 + (i % 6) }));
      me.inventory = everySpecies;
    }
    await route.fulfill({ response: res, json: me });
  }));
  await page.route('**/api/breeding/*/collect', (route) => {
    collected.add(decodeURIComponent(route.request().url().split('/').at(-2) ?? ''));
    return route.fulfill({ json: HARVEST });
  });
  return state;
}

/** A first discoverer's name as long as the API allows (20 characters), with Vietnamese marks. */
export const LONG_DISCOVERER = 'Nguyễn Thị Minh Khai';

export interface CodexMock {
  /**
   * /api/codex with every state, by catalog index: every third chemical unknown; a compound after it mined but never
   * bred ("chưa lai tạo", 4 held); the rest owned (1 to 5 held), every fourth with a first discoverer. false = the real
   * answer.
   */
  mix: boolean;
}

/** Install the Codex mock. Change the returned state, then reopen the room to show it. */
export async function mockCodex(page: Page): Promise<CodexMock> {
  const state: CodexMock = { mix: false };
  let kinds: Map<string, string> | null = null;
  await page.route('**/api/codex', ended(async (route) => {
    if (!state.mix) return route.fallback();
    const res = await route.fetch();
    const body = (await res.json()) as { entries: { chemicalId: string }[] };
    kinds ??= new Map(((await (await page.request.get('/api/catalog')).json()) as { chemicals: { id: string; kind: string }[] })
      .chemicals.map((c) => [c.id, c.kind]));
    body.entries = body.entries.map((e, i) => {
      if (i % 3 === 1) return { ...e, state: 'unknown', count: 0, bred: false, firstDiscoverer: null };
      if (kinds!.get(e.chemicalId) === 'compound' && i % 3 === 2) return { ...e, state: 'discovered', count: 4, bred: false, firstDiscoverer: null };
      const first = i % 4 === 0 ? { displayName: LONG_DISCOVERER, at: '2026-01-01T00:00:00.000Z' } : null;
      return { ...e, state: 'owned', count: 1 + (i % 5), bred: true, firstDiscoverer: first };
    });
    await route.fulfill({ response: res, json: body });
  }));
  return state;
}
