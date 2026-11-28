import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, PHONE, newPlayer, openRoom, type Room, type Size } from './helpers/rooms';
import { E2E_WEB_URL } from './env';

/**
 * Lazy-load gate: the island loads no room picture and no sway sprite sheet; opening a room requests only that room's own
 * picture for this size, never another room's. Which file a size uses comes from tokens.css: the room frame paints the
 * backdrop only from 640 px (.room-frame[data-backdrop] inside min-width: 640px); the phone band (.room-band, the only
 * user of the band picture) is hidden from 640 px (sm:hidden). So at 1280 px a room requests backdrop.webp and never
 * band.webp; at 390 px band.webp and never backdrop.webp.
 * The requests are the product's own: this test never calls settle() (which decodes the pictures a room shows).
 * Codex and Bảng tuần hoàn share one scene folder, and the browser keeps what Codex loaded, so the table may make no
 * request of its own: it is checked for "nothing of another room and not the other size's file".
 */
const ORDER: Room[] = ['market', 'workshop', 'labs', 'breeding', 'codex', 'table'];
const SCENE: Record<Room, string> = { market: 'market', workshop: 'workshop', labs: 'labs', breeding: 'breeding', codex: 'codex', table: 'codex' };
const SCENES = [...new Set(Object.values(SCENE))];
const SWAY = ['/assets/monsters/sway/', '/assets/products/sway/'];

const urls = (log: string[], from: number) => log.slice(from);
const roomFiles = (log: string[], scene: string) => log.filter((u) => new URL(u).pathname.startsWith(`/assets/rooms/${scene}/`));

function record(page: Page) {
  const log: string[] = [];
  page.on('request', (r) => log.push(r.url()));
  return log;
}

const paths = (log: string[]) => log.map((u) => new URL(u).pathname);

/** Wait until no request has started for 500 ms (the 'networkidle' load state fires once per page load, not per room). */
async function quiet(page: Page, log: string[]) {
  for (let n = -1; n !== log.length;) {
    n = log.length;
    await page.waitForTimeout(500);
  }
}

for (const [size, own, other] of [[DESKTOP, 'backdrop.webp', 'band.webp'], [PHONE, 'band.webp', 'backdrop.webp']] as [Size, string, string][]) {
  test(`Rooms load lazily at ${size.name}: no room picture or sway sheet before a room opens; each room requests only its own ${own}`, async ({ page }) => {
    test.setTimeout(120_000);
    const log = record(page);
    await newPlayer(page, size, 'lazy');
    await page.waitForLoadState('networkidle');

    // The island is up (it asked the API and the app bundle), and still nothing of a room or a sway sheet.
    expect(log.some((u) => new URL(u).pathname === '/api/me'), 'the island asked the API').toBe(true);
    const before = paths(log);
    expect(before.filter((p) => p.startsWith('/assets/rooms/')), 'room pictures before any room opens').toEqual([]);
    expect(before.filter((p) => SWAY.some((s) => p.startsWith(s))), 'sway sheets before any room opens').toEqual([]);

    for (const room of ORDER) {
      const from = log.length;
      await openRoom(page, room);
      const scene = SCENE[room];
      const ownPath = `/assets/rooms/${scene}/${own}`;
      // The room itself asks for its picture once its dialog is up (the table may reuse the Codex's).
      if (room !== 'table') {
        await expect.poll(() => paths(urls(log, from)), { message: `${room} requested its own ${own}`, timeout: 10_000 }).toContain(ownPath);
      }
      await quiet(page, log);
      const mine = urls(log, from);
      for (const otherScene of SCENES.filter((s) => s !== scene)) {
        expect(roomFiles(mine, otherScene), `opening ${room} requested pictures of ${otherScene}`).toEqual([]);
      }
      const sceneFiles = paths(roomFiles(log, scene));
      expect(sceneFiles, `${room}: its own ${own} (the table: requested by the Codex before it)`).toContain(ownPath);
      expect(sceneFiles, `${room} requested ${other}, the other size's picture`).not.toContain(`/assets/rooms/${scene}/${other}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    // Nothing left the origin during the whole run (data: and blob: stay inside the page).
    const outside = log.filter((u) => !/^(data|blob):/.test(u) && new URL(u).origin !== new URL(E2E_WEB_URL).origin);
    expect(outside, 'requests outside the origin').toEqual([]);
  });
}
