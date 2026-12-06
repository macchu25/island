import { expect, type Page } from '@playwright/test';

/**
 * Every spec opens the game through `gameUrl`. The gate's room, HUD and game-loop specs keep running on the classic
 * island for now (island C is the product default, but slow under software GL): GATE_ISLAND is the one line to change
 * when they move to island C. null opens the product default (no `island` parameter).
 */
export const GATE_ISLAND: 'classic' | 'c' | null = 'classic';

/**
 * The game page with the gate's island and extra query parameters, for example `gameUrl('e2e=1')`. An `island` in
 * `extra` wins over the gate's; `island` = null opens the product default (island C) unless `extra` names one.
 */
export function gameUrl(extra = '', island: 'classic' | 'c' | null = GATE_ISLAND): string {
  const more = new URLSearchParams(extra.replace(/^[?&]/, ''));
  const q = new URLSearchParams();
  if (island && !more.has('island')) q.set('island', island);
  for (const [k, v] of more) q.append(k, v);
  const s = q.toString();
  return s ? `/?${s}` : '/';
}

/** The round command button, bottom right of the island (named "Mở menu" closed, "Đóng menu" open). */
export const menuButton = (page: Page) => page.getByRole('button', { name: /^(Mở|Đóng) menu$/ });

/**
 * Open a room (or "Cài đặt") the way a player does now: open the command button's fan, then choose the item. The fan
 * replaced the old top bar; every spec that clicked a top-bar button goes through here.
 */
export async function openFromMenu(page: Page, name: string) {
  const cmd = menuButton(page);
  if ((await cmd.getAttribute('aria-expanded')) !== 'true') await cmd.click();
  await expect(cmd).toHaveAttribute('aria-expanded', 'true');
  await page.locator('.hud-fan').getByRole('button', { name, exact: true }).click();
  await expect(page.getByRole('button', { name: 'Mở menu' })).toHaveAttribute('aria-expanded', 'false');
}
