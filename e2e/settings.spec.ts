import { expect, test, type Page } from '@playwright/test';
import { gameUrl, openFromMenu } from './helpers/game';
import { DESKTOP, newPlayer } from './helpers/rooms';
import { islandProbe, STARTERS_ON_ISLAND, type Probe } from './probe';

/**
 * "Cài đặt", opened from the command button's fan: the volume sliders keep their values across a reload; the graphics
 * quality option drives island C's level (the probe's level and the "Đang dùng" line); the classic island has no
 * ladder, so the control is off there.
 */

const settingsOf = (page: Page) => page.getByRole('dialog', { name: 'Cài đặt' });

test('volume: a slider moved with the keyboard keeps its value after a reload; on the classic island the quality control is off', async ({ page }) => {
  await newPlayer(page, DESKTOP, 'setvol');
  await openFromMenu(page, 'Cài đặt');
  const settings = settingsOf(page);
  const music = settings.getByRole('slider', { name: 'Nhạc' });
  await expect(music).toHaveValue('50');
  await music.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 37; i++) await page.keyboard.press('ArrowRight');
  await expect(music).toHaveValue('37');
  await expect(settings.locator('output').nth(1)).toHaveText('37%');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('chemimon.sound.v1') ?? 'null') as unknown);
  expect(stored).toEqual({ muted: false, master: 0.8, music: 0.37, ambience: 0.4, sfx: 0.8 });

  // The classic island (the gate's island here): no ladder.
  const group = settings.getByRole('group', { name: 'Chất lượng hình ảnh' });
  for (const r of await group.getByRole('radio').all()) await expect(r).toBeDisabled();
  await expect(group.getByRole('radio', { name: 'Tự động' })).toBeChecked();
  await expect(settings.getByText(/^Đang dùng/)).toHaveCount(0);

  await page.reload();
  await openFromMenu(page, 'Cài đặt');
  await expect(settingsOf(page).getByRole('slider', { name: 'Nhạc' })).toHaveValue('37');
  await expect(settingsOf(page).getByRole('slider', { name: 'Tổng' })).toHaveValue('80');
});

test('quality (island C, starting from Tự động): a level option moves the level the probe reports; "Đang dùng" follows once it lands; it survives a reload', async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await newPlayer(page, DESKTOP, 'setq');
  // Island C, automatic quality: no quality parameter (one visit with quality=auto clears a stored level first).
  await page.goto(gameUrl('e2e=1&quality=auto', null));
  await expect(page.getByTestId('island').locator('canvas')).toBeVisible();
  await page.goto(gameUrl('e2e=1', null));
  await expect
    .poll(() => page.evaluate(() => {
      const p = (window as unknown as { __island?: Probe }).__island;
      return p ? { n: p.monsters().length, drawn: p.frames() > 0, level: typeof p.level() } : null;
    }), { timeout: 120_000, intervals: [250, 500, 1_000] })
    .toEqual({ n: STARTERS_ON_ISLAND, drawn: true, level: 'number' });

  await openFromMenu(page, 'Cài đặt');
  const settings = settingsOf(page);
  const group = settings.getByRole('group', { name: 'Chất lượng hình ảnh' });
  for (const r of await group.getByRole('radio').all()) await expect(r).toBeEnabled();
  await expect(group.getByRole('radio', { name: 'Tự động' })).toBeChecked();
  // A low level the island is not at now (a high one would stall the software renderer).
  const start = await islandProbe(page, (pr: Probe) => pr.level());
  const [target, name] = start === 0 ? [1, 'Thấp'] : [0, 'Tối thiểu'];
  console.log(`quality: automatic level ${start}, choosing ${name} (${target})`);
  // The segment is the radio's label: a player clicks the label.
  await group.getByText(name, { exact: true }).click();
  await expect(group.getByRole('radio', { name })).toBeChecked();
  await expect.poll(() => islandProbe(page, (pr: Probe) => pr.level()), { timeout: 30_000 }).toBe(target);
  await expect(settings.getByText(/^Đang dùng/)).toHaveText(`Đang dùng: ${name}`, { timeout: 120_000 });
  expect(await page.evaluate(() => localStorage.getItem('chemimon.quality.pref'))).toBe(String(target));
  const log = await page.evaluate(() => (window as unknown as { __islandLevelLog?: { to: number; reason: string }[] }).__islandLevelLog ?? []);
  expect(log.at(-1), 'the last level change is the player\'s').toMatchObject({ to: target, reason: 'pref' });

  // The preference holds across a reload: the island starts at it.
  await page.reload();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __island?: Probe }).__island?.level() ?? null), { timeout: 120_000 }).toBe(target);
  await openFromMenu(page, 'Cài đặt');
  await expect(settingsOf(page).getByRole('radio', { name })).toBeChecked();
  // Back to automatic.
  await settingsOf(page).getByText('Tự động', { exact: true }).click();
  await expect(settingsOf(page).getByRole('radio', { name: 'Tự động' })).toBeChecked();
  expect(await page.evaluate(() => localStorage.getItem('chemimon.quality.pref'))).toBe('auto');
  await expect(settingsOf(page).getByText(/^Đang dùng/)).toBeVisible();
  expect(errors, 'uncaught page errors').toEqual([]);
});
