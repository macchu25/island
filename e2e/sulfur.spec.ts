import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('shelter the sulfur collectors as the wind shifts', async ({page}) => {
  const name = 'Ash' + randomUUID().slice(0,8);
  const registration = await page.request.post('/api/auth/register', {
    data: { displayName:name, email:name+'@example.com', password:randomUUID() },
  });
  expect(registration.status()).toBe(201);
  const errors:string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if(m.type()==='error' && /shader|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  await openIsland(page,6);
  if(process.env.SULFUR_SHOTS) await page.screenshot({path:'.superpowers/sulfur-home.png'});
  await page.getByRole('button',{name:/Mưa lưu huỳnh/}).click();
  const dialog = page.getByRole('dialog');
  const picker = dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Mưa Lưu Huỳnh');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({x:0,y:0,...page.viewportSize()});
  if(process.env.SULFUR_SHOTS) await dialog.screenshot({path:'.superpowers/sulfur.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(picker).toBeDisabled();
  const confirm = dialog.getByRole('button',{name:'Đón mưa'});
  const sites = dialog.locator('.sulfur-site');
  for(let wave=1;wave<=6;wave++) {
    await expect(dialog.getByText('Đợt '+wave+'/6')).toBeVisible();
    await expect(confirm).toBeDisabled();
    const clouds = dialog.locator('.sulfur-cloud[data-falling=false]');
    await expect(clouds).toHaveCount(2);
    const targets = await clouds.evaluateAll(nodes=>nodes.map(node=>
      Number(node.getAttribute('data-from'))+Number(node.getAttribute('data-wind'))));
    const miss = [1,2,3,4,5].find(id=>!targets.includes(id))!;
    await page.keyboard.press(String(targets[0]));
    await sites.nth(miss-1).click();
    await expect(confirm).toBeEnabled();
    if(wave!==1) {
      await page.keyboard.press(String(miss));
      await sites.nth(targets[1]!-1).click();
    }
    if(process.env.SULFUR_SHOTS && wave===3) await dialog.screenshot({path:'.superpowers/sulfur-wind.png'});
    await confirm.click();
    await expect(dialog.locator('[data-outcome=saved]')).toHaveCount(wave===1 ? 1:2);
    await expect(dialog.locator('[data-outcome=lost]')).toHaveCount(wave===1 ? 1:0);
    if(process.env.SULFUR_SHOTS && wave===4) {
      await page.waitForFunction(()=>Number(document.querySelector('.sulfur-splash')?.getAnimations()[0]?.currentTime)>700);
      await page.screenshot({path:'.superpowers/sulfur-rain.png'});
    }
  }
  await expect(dialog.getByText(/Kết thúc luyện tập/)).toBeVisible();
  await expect(dialog.getByText(/Chuỗi 5/)).toBeVisible();
  const score = Number.parseInt(await dialog.locator('.hail-score b').innerText(),10);
  expect(score).toBeGreaterThan(0);
  const best = 'Kỷ lục · '+score;
  await expect(dialog.locator('small')).toHaveText(best);
  await expect(picker).toBeEnabled();
  await dialog.getByText('Chơi lại').click();
  await expect(dialog.getByText('Đợt 1/6')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await openIsland(page,6);
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('2');
  await expect(dialog.getByText(best)).toBeVisible();
  await expect(dialog.getByText('Bắt đầu luyện tập')).toBeVisible();
  if(process.env.SULFUR_SHOTS) await dialog.screenshot({path:'.superpowers/sulfur-wide.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(dialog.getByText('Giữ được 0/2 mẫu · +0 điểm')).toBeVisible({timeout:12000});
  await expect(dialog.getByText('Đợt 2/6')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});
