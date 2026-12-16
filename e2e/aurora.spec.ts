import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('track aurora samples on the observatory map', async ({page})=>{
  test.setTimeout(100000);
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
  if(process.env.AURORA_SHOTS) await page.screenshot({path:'.superpowers/aurora-home.png'});
  await page.getByRole('button',{name:/Cực quang đỏ/}).click();
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Đêm Cực Quang Đỏ');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({x:0,y:0,...page.viewportSize()});
  if(process.env.AURORA_SHOTS) await dialog.screenshot({path:'.superpowers/aurora.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(picker).toBeDisabled();
  const target=dialog.locator('.aurora-target');
  const focus=dialog.locator('.aurora-focus');
  const tracking=dialog.locator('.aurora-field[data-phase=tracking]');
  await expect(tracking).toBeVisible();
  const before=await focus.boundingBox();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async()=>(await focus.boundingBox())?.x).toBeGreaterThan(before!.x);
  for(let wave=1;wave<=7;wave++){
    await expect(dialog.getByText('Lượt '+wave+'/7')).toBeVisible();
    await expect(tracking).toBeVisible();
    if(wave===1 && process.env.AURORA_SHOTS) await page.screenshot({path:'.superpowers/aurora-track.png'});
    if(wave===4) {
      await expect(dialog.getByText(/Mất tín hiệu/)).toBeVisible({timeout:11000});
      await expect(dialog.getByText(/Chuỗi 0/)).toBeVisible();
      continue;
    }
    while(await tracking.isVisible()){
      const star=await target.boundingBox();
      if(!star) break;
      await page.mouse.move(star.x+star.width/2,star.y+star.height/2);
      await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())));
    }
    await expect(dialog.locator('.aurora-field[data-phase=caught]')).toBeVisible();
  }
  await expect(picker).toBeEnabled();
  await expect(dialog.getByText(/Kết thúc luyện tập/)).toBeVisible();
  const record=await dialog.getByText(/Kỷ lục/).innerText();
  expect(record).not.toContain('· 0');
  await dialog.getByText('Chơi lại').click();
  await expect(dialog.getByText('Lượt 1/7')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('3');
  await expect(dialog.getByText(record)).toBeVisible();
  if(process.env.AURORA_SHOTS) await dialog.screenshot({path:'.superpowers/aurora-wide.png'});
  await picker.selectOption('2');
  await expect(dialog).toHaveAccessibleName('Mưa Lưu Huỳnh');
  expect(errors).toEqual([]);
});
