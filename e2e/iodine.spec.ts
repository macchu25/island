import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('find iodine in the inlet mist', async ({page})=>{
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
  if(process.env.MIST_SHOTS) await page.screenshot({path:'.superpowers/mist-home.png'});
  await page.getByRole('button',{name:/Sương Iodine/}).click();
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Sương Iodine');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({x:0,y:0,...page.viewportSize()});
  if(process.env.MIST_SHOTS) await dialog.screenshot({path:'.superpowers/mist.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(picker).toBeDisabled();
  const field=dialog.locator('.mist-field');
  const plumes=field.getByRole('button');
  for(let i=1;i<=7;i++){
    await expect(dialog.getByText('Đợt '+i+'/7')).toBeVisible();
    await expect(field).toHaveAttribute('data-phase','search');
    const count=i<3?3:i<5?5:7;
    await expect(plumes).toHaveCount(count);
    if(i===6) {
      await expect(field).toHaveAttribute('data-phase','timeout',{timeout:12000});
      await expect(dialog.getByText(/Chuỗi 0/)).toBeVisible();
      continue;
    }
    const goal=await dialog.locator('footer strong').innerText();
    for(let j=0;j<count;j++){
      const site=plumes.nth(j);
      if(i===1) await page.keyboard.press('ArrowRight');
      else if(i===4) await page.keyboard.press(String(j+1));
      else await site.hover();
      await expect(site.locator('.mist-mark')).toBeVisible();
      const label=await site.getAttribute('aria-label');
      if(i===5 && j===0 && process.env.MIST_SHOTS) {
        await dialog.screenshot({path:'.superpowers/mist-hunt.png'});
      }
      if(label?.endsWith(goal)!==(i!==3)) continue;
      if(i===1||i===4) await page.keyboard.press('Enter');
      else await site.click();
      break;
    }
    await expect(field).toHaveAttribute('data-phase',i===3?'wrong':'caught');
    if(i===3) await expect(dialog.getByText(/Nhầm cột sương/)).toBeVisible();
  }
  await expect(dialog.getByText('Đã thu 5/7 mẫu CH₃I · 500 điểm')).toBeVisible();
  await expect(picker).toBeEnabled();
  if(process.env.MIST_SHOTS) await dialog.screenshot({path:'.superpowers/mist-finish.png'});
  await dialog.getByText('Chơi lại').click();
  await expect(dialog.getByText('Đợt 1/7')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await openIsland(page,6);
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('5');
  await expect(dialog.locator('small')).toHaveText('Kỷ lục · 500');
  if(process.env.MIST_SHOTS) await dialog.screenshot({path:'.superpowers/mist-wide.png'});
  await dialog.getByRole('button',{name:'Về đảo'}).click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});
