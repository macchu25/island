import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('practice super storm on the full event map', async ({page}) => {
  const name = 'Sea' + randomUUID().slice(0,8);
  const registration = await page.request.post('/api/auth/register', {
    data: { displayName: name, email: name + '@example.com', password: randomUUID() },
  });
  expect(registration.status()).toBe(201);
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', m => {
    if (m.type()==='error' && /shader|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  await openIsland(page, 6);
  if (process.env.STORM_SHOTS) await page.screenshot({path:'.superpowers/storm-home.png'});
  await page.getByRole('button', {name:/Siêu bão điện/}).click();
  const dialog = page.getByRole('dialog');
  const picker = dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Siêu Bão Điện');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({ x:0, y:0, ...page.viewportSize() });
  if (process.env.STORM_SHOTS) await dialog.screenshot({path:'.superpowers/storm.png'});
  await dialog.getByRole('button',{name:'Bắt đầu luyện tập'}).click();
  await expect(picker).toBeDisabled();
  await expect(dialog.getByText('Đợt 1/9')).toBeVisible();
  await page.keyboard.press('1');
  await expect(dialog.getByText(/Quá sớm/)).toBeVisible();
  const next = dialog.locator('button[data-state=collect]');
  for(let wave=2;wave<=9;wave++) {
    await expect(dialog.getByText('Đợt '+wave+'/9')).toBeVisible();
    await expect(next).toBeVisible();
    if(wave===2 && process.env.STORM_SHOTS) await page.screenshot({path:'.superpowers/storm-collect.png'});
    if (wave%2) {
      const key = await next.getAttribute('aria-keyshortcuts');
      await page.keyboard.press(key!);
    } else await next.click();
    await expect(dialog.getByText(/Chuỗi /)).toContainText('Chuỗi '+(wave-1));
  }
  await expect(dialog.getByText(/Kết thúc luyện tập/)).toBeVisible();
  await expect(picker).toBeEnabled();
  const record = await dialog.getByText(/Kỷ lục/).innerText();
  expect(record).not.toContain('· 0');
  await dialog.getByRole('button',{name:'Chơi lại'}).click();
  await expect(dialog.getByText('Đợt 1/9')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('1');
  await expect(dialog.getByText(record)).toBeVisible();
  await expect(dialog.getByText('Bắt đầu luyện tập')).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await expect(dialog.locator('canvas')).toHaveCSS('width','1680px');
  if (process.env.STORM_SHOTS) await dialog.screenshot({path:'.superpowers/storm-wide.png'});
  expect(errors).toEqual([]);
});
