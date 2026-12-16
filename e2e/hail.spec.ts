import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('practice hail from home, score and close', async ({ page }) => {
  const name = 'Ice' + randomUUID().slice(0, 8);
  const response = await page.request.post('/api/auth/register', {
    data: { displayName: name, email: name + '@example.com', password: randomUUID() },
  });
  expect(response.status()).toBe(201);
  await openIsland(page, 6);
  await page.getByRole('button', { name: /Mưa đá/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Mưa Đá Toàn Cầu' });
  await dialog.getByText('Bắt đầu luyện tập').click();
  const targets = await dialog.locator('[data-lit=true]').evaluateAll(nodes =>
    nodes.map(node => Array.from(node.parentElement!.children).indexOf(node)));
  expect(targets).toHaveLength(3);
  for (const i of targets) await dialog.locator('.hail-field button').nth(i).click();
  await expect(dialog.getByText('12 điểm')).toBeVisible();
  await dialog.getByText('Đợt tiếp theo').click();
  await expect(dialog.getByText('Đợt 2/6')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
