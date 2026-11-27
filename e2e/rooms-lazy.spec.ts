import { expect, test, type Page } from '@playwright/test';
import { DESKTOP, PHONE, newPlayer, openRoom, settle, type Room, type Size } from './helpers/rooms';
import { E2E_WEB_URL } from './env';

/**
 * Lazy-load gate: the island loads no room picture and no sway sprite sheet; opening a room requests only that room's own
 * pictures (the scene's backdrop on a desktop, its band on a phone), never another room's. Codex and Bảng tuần hoàn share
 * one scene folder, and the browser keeps what Codex loaded, so the table is only checked for "nothing of another room".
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

for (const [size, own] of [[DESKTOP, 'backdrop.webp'], [PHONE, 'band.webp']] as [Size, string][]) {
  test(`Rooms load lazily at ${size.name}: no room picture or sway sheet before a room opens; each room requests only its own scene`, async ({ page }) => {
    test.setTimeout(120_000);
    const log = record(page);
    await newPlayer(page, size, 'lazy');
    await page.waitForLoadState('networkidle');

    // The island is up (it asked the API and the app bundle), and still nothing of a room or a sway sheet.
    expect(log.some((u) => new URL(u).pathname === '/api/me'), 'the island asked the API').toBe(true);
    const before = log.map((u) => new URL(u).pathname);
    expect(before.filter((p) => p.startsWith('/assets/rooms/')), 'room pictures before any room opens').toEqual([]);
    expect(before.filter((p) => SWAY.some((s) => p.startsWith(s))), 'sway sheets before any room opens').toEqual([]);

    for (const room of ORDER) {
      const from = log.length;
      await openRoom(page, room);
      await settle(page, room);
      await page.waitForLoadState('networkidle');
      const scene = SCENE[room];
      const mine = urls(log, from);
      for (const other of SCENES.filter((s) => s !== scene)) {
        expect(roomFiles(mine, other), `opening ${room} requested pictures of ${other}`).toEqual([]);
      }
      // Not vacuous: this room's own picture was requested, in this opening or (the table) in the Codex before it.
      const own_ = roomFiles(log, scene).map((u) => new URL(u).pathname);
      expect(own_, `${room} requested its own ${own}`).toContain(`/assets/rooms/${scene}/${own}`);
      if (room !== 'table') expect(roomFiles(mine, scene).length, `${room} loaded its own pictures on opening`).toBeGreaterThan(0);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }

    // Nothing left the origin during the whole run (data: and blob: stay inside the page).
    const outside = log.filter((u) => !/^(data|blob):/.test(u) && new URL(u).origin !== new URL(E2E_WEB_URL).origin);
    expect(outside, 'requests outside the origin').toEqual([]);
  });
}
