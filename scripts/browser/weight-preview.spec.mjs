import {test,expect} from '@playwright/test';
import {createPreviewServer} from '../preview-food-weight.mjs';
let server,url;
test.beforeAll(async()=>{server=createPreviewServer();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));url='http://127.0.0.1:'+server.address().port});
test.afterAll(async()=>{await new Promise(resolve=>server.close(resolve))});
test('isolated preview runs the actual app, persists locally, and sends no external requests',async({page})=>{
 const outside=[];await page.route('**/*',route=>{if(new URL(route.request().url()).hostname==='127.0.0.1')return route.continue();outside.push(route.request().url());return route.abort()});
 await page.goto(url);await expect(page.locator('#preview-banner')).toContainText('Вымышленные данные');await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));
 await page.locator('#ai').fill('макароны 300 г');await page.locator('.cmp .sb').click();await page.locator('#nutrition-choice').getByRole('button',{name:'После варки',exact:true}).click();await expect.poll(()=>page.evaluate(()=>S.log[cur()]?.[0]?.k)).toBe(474);
 await page.reload();await expect(page.locator('#tabs')).toBeVisible();expect(await page.evaluate(()=>S.log[cur()][0].k)).toBe(474);expect(await page.evaluate(()=>KEY)).toBe('kalorii-v1-telegram-12345001');
 expect(await page.evaluate(()=>fetch('https://example.com').then(()=>false,()=>true))).toBe(true);expect(outside).toEqual([]);
 for(const path of ['/worker/wrangler.jsonc','/.git/config','/scripts/preview-food-weight.mjs','/sw.js'])expect((await page.request.get(url+path)).status()).toBe(404);
});
