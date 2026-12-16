import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('practice hail from home, score and close', async ({ page }) => {
  const name = 'Ice' + randomUUID().slice(0, 8);
  const response = await page.request.post('/api/auth/register', {
    data: { displayName: name, email: name + '@example.com', password: randomUUID() },
  });
  expect(response.status()).toBe(201);
  const shaderErrors: string[] = [];
  page.on('console', message => {
    if (message.type() === 'error' && /shader|GL_INVALID/i.test(message.text())) shaderErrors.push(message.text());
  });
  await openIsland(page, 6);
  await page.getByRole('button', { name: /Mưa đá/ }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toHaveAccessibleName('Mưa Đá Toàn Cầu');
  const picker = dialog.getByRole('combobox');
  await expect(picker.locator('option')).toHaveCount(15);
  for (let i = 1; i <= 15; i++) {
    await picker.selectOption(String(i % 15));
    const canvas = dialog.locator('canvas');
    await expect(canvas).toBeVisible();
    expect(await canvas.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });
    if (process.env.HAIL_SHOTS) await dialog.screenshot({ path: '.superpowers/map-' + i + '.png' });
  }
  await dialog.getByText('Bắt đầu luyện tập').click();
  const targets = await dialog.locator('[data-lit=true]').evaluateAll(nodes =>
    nodes.map(node => Array.from(node.parentElement!.querySelectorAll('button')).indexOf(node as HTMLButtonElement)));
  expect(targets).toHaveLength(3);
  await expect(dialog.locator('.hail-field button').first()).toBeEnabled();
  await expect(dialog.locator('[data-lit=true]')).toHaveCount(0);
  if (process.env.HAIL_SHOTS) await dialog.screenshot({ path: '.superpowers/hail-hidden.png' });
  for (const i of targets) await dialog.locator('.hail-field button').nth(i).click();
  await expect(dialog.getByText('12 điểm')).toBeVisible();
  await dialog.getByText('Đợt tiếp theo').click();
  await expect(dialog.getByText('Đợt 2/6')).toBeVisible();
  if (process.env.HAIL_SHOTS) await dialog.screenshot({ path: '.superpowers/hail-round.png' });
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(shaderErrors).toEqual([]);
});
