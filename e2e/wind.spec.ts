import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('track wind samples on the bay map', async ({page})=>{
  test.setTimeout(120000);
  const name='Star'+randomUUID().slice(0,8);
  const response=await page.request.post('/api/auth/register',{
    data:{displayName:name,email:name+'@example.com',password:randomUUID()},
  });
  expect(response.status()).toBe(201);
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('console',m=>{
    if(m.type()==='error' && /shader|GL_INVALID/i.test(m.text())) errors.push(m.text());
  });
  await openIsland(page,6);
  if(process.env.WIND_SHOTS) await page.screenshot({path:'.superpowers/wind-home.png'});
  await page.getByRole('button',{name:/Gió biển sâu/}).click();
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Gió Biển Sâu');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({x:0,y:0,...page.viewportSize()});
  if(process.env.WIND_SHOTS) await dialog.screenshot({path:'.superpowers/wind.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(picker).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(dialog.locator('.wind-course[data-channel="-1"]')).toHaveAttribute('aria-pressed','true');
  const settled=dialog.locator('.wind-field[data-settled=true]');
  for(let i=1;i<=8;i++){
    await expect(dialog.getByText('Đợt '+i+'/8')).toBeVisible();
    await expect(dialog.locator('.wind-current')).toHaveCount(3);
    if(i===1 && process.env.WIND_SHOTS){
      await expect(settled).toBeVisible({timeout:10000});
      await dialog.screenshot({path:'.superpowers/wind-left.png'});
    }
    if(i===2) await page.keyboard.press('3');
    if(i===3 && process.env.WIND_SHOTS){
      await page.waitForTimeout(1960);
      await dialog.screenshot({path:'.superpowers/wind-swap.png'});
    }
    const goal=await dialog.locator('footer em').innerText();
    await expect(settled).toBeVisible({timeout:10000});
    const marker=settled.locator('.wind-current').filter({hasText:goal});
    const lane=Number(await marker.getAttribute('data-channel'));
    if(i===5) {
      await page.keyboard.press(lane===1 ? '1' : '3');
      await expect(dialog.getByText('Lỡ luồng '+goal)).toBeVisible({timeout:9000});
      await expect(dialog.getByText(/Chuỗi 0/)).toBeVisible();
      continue;
    }
    const course=settled.locator('.wind-course[data-channel="'+lane+'"]');
    if(i%2) await course.click();
    else await page.keyboard.press(String(lane+2));
    await expect(course).toHaveAttribute('aria-pressed','true');
    if(i===2 && process.env.WIND_SHOTS) await dialog.screenshot({path:'.superpowers/wind-right.png'});
    if(i<8) await expect(dialog.locator('.wind-result')).toContainText('+',{timeout:9000});
  }
  await expect(dialog.getByText(/Đã cập bến/)).toBeVisible({timeout:9000});
  await expect(dialog.getByText(/Chuỗi 3/)).toBeVisible();
  await expect(picker).toBeEnabled();
  await expect(dialog.locator('small')).not.toHaveText('Kỷ lục · 0');
  const record=await dialog.locator('small').innerText();
  if(process.env.WIND_SHOTS) await dialog.screenshot({path:'.superpowers/wind-finish.png'});
  await dialog.getByText('Chơi lại').click();
  await expect(dialog.getByText('Đợt 1/8')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('4');
  await expect(dialog.locator('small')).toHaveText(record);
  if(process.env.WIND_SHOTS) await dialog.screenshot({path:'.superpowers/wind-wide.png'});
  await dialog.getByRole('button',{name:'Về đảo'}).click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});
