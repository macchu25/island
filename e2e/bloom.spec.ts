import { randomUUID } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { openIsland } from './probe';

test('sample algae blooms over the reef', async ({page})=>{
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
  if(process.env.REEF_SHOTS) await page.screenshot({path:'.superpowers/reef-home.png'});
  await page.getByRole('button',{name:/Mùa tảo nở hoa/}).click();
  const dialog=page.getByRole('dialog');
  const picker=dialog.getByRole('combobox');
  await expect(dialog).toHaveAccessibleName('Mùa Tảo Nở Hoa');
  expect(await dialog.locator('canvas').boundingBox()).toEqual({x:0,y:0,...page.viewportSize()});
  if(process.env.REEF_SHOTS) await dialog.screenshot({path:'.superpowers/reef.png'});
  await dialog.getByText('Bắt đầu luyện tập').click();
  await expect(picker).toBeDisabled();
  const field=dialog.locator('.bloom-field');
  const cluster=field.getByRole('button');
  for(let wave=1;wave<=8;wave++){
    await expect(dialog.getByText('Đợt '+wave+'/8')).toBeVisible({timeout:7000});
    await expect(cluster).toBeEnabled();
    if(wave===1 && process.env.REEF_SHOTS) await dialog.screenshot({path:'.superpowers/reef-sample.png'});
    if(wave===3){
      await page.keyboard.press('Space');
      await expect(field).toHaveAttribute('data-result','early');
      await expect(dialog.getByText(/Chuỗi 0/)).toBeVisible();
      continue;
    }
    if(wave===4){
      await page.keyboard.down('Space');
      await expect(field).toHaveAttribute('data-result','overflow');
      await page.keyboard.up('Space');
      continue;
    }
    if(wave===5) {
      await expect(field).toHaveAttribute('data-result','escaped',{timeout:9500});
      continue;
    }
    const mouse=wave===1||wave===6;
    if(mouse){
      const box=(await cluster.boundingBox())!;
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await page.mouse.down();
      await page.mouse.move(15,350);
    } else await page.keyboard.down('Space');
    await page.waitForSelector('.bloom-target[data-state=ready]',{timeout:4500});
    if(mouse) await page.mouse.up();
    else await page.keyboard.up('Space');
    await expect(field).toHaveAttribute('data-result','caught');
  }
  await expect(dialog.getByText(/Hoàn thành luyện tập/)).toBeVisible();
  await expect(dialog.getByText(/Chuỗi 3/)).toBeVisible();
  const score=Number.parseInt(await dialog.locator('.hail-score b').innerText(),10);
  expect(score).toBeGreaterThan(0);
  await expect(dialog.locator('small')).toHaveText('Kỷ lục · '+score);
  await expect(picker).toBeEnabled();
  if(process.env.REEF_SHOTS) await dialog.screenshot({path:'.superpowers/reef-finish.png'});
  await dialog.getByText('Chơi lại').click();
  await expect(dialog.getByText('Đợt 1/8')).toBeVisible();
  await page.keyboard.down('Space');
  if(process.env.REEF_SHOTS){
    await page.waitForSelector('.bloom-target[data-state=ready]',{timeout:4500});
    await page.screenshot({path:'.superpowers/reef-ready.png'});
  }
  await page.keyboard.press('Escape');
  await page.keyboard.up('Space');
  await expect(dialog).toBeHidden();
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.setViewportSize({width:1680,height:800});
  await openIsland(page,6,true);
  await page.getByRole('button',{name:/Mưa đá/}).click();
  await picker.selectOption('6');
  await expect(dialog.locator('small')).toHaveText('Kỷ lục · '+score);
  if(process.env.REEF_SHOTS) await dialog.screenshot({path:'.superpowers/reef-wide.png'});
  await dialog.getByRole('button',{name:'Về đảo'}).click();
  await expect(dialog).toBeHidden();
  expect(errors).toEqual([]);
});
