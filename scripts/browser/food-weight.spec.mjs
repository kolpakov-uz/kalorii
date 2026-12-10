import {test,expect} from '@playwright/test';
const samples={rice:'рис',pasta:'макароны из твердых сортов пшеницы',buckwheat:'гречка',oats:'овсяные хлопья',millet:'пшено',bulgur:'булгур',couscous:'кускус',barley:'перловая крупа',lentils:'чечевица',chickpeas:'нут',kidney:'красная фасоль',peas:'колотый горох',chicken:'куриное филе'};
async function open(page,answer){
 const ai=[];
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();
  if(url.hostname==='kalorii-ai.crytime04.workers.dev'){
   const data=route.request().postDataJSON();
   if(!['access','nutrition'].includes(data.mode))ai.push(data.mode);
   return route.fulfill({json:data.mode==='access'?{allowed:true}:data.mode==='nutrition'?{text:'{"rows":[]}'}:{text:JSON.stringify(answer||{actions:[],reply:'Локальный тест: ИИ отключён'})}});
  }
  return route.fulfill({body:'',contentType:'text/javascript'});
 });
 await page.addInitScript(()=>{
  window.Telegram={WebApp:{initData:'synthetic-only',initDataUnsafe:{user:{id:12345}},colorScheme:'dark',isVersionAtLeast:()=>false,onEvent(){},ready(){},expand(){}}};
  if(!localStorage.getItem('kalorii-v1-telegram-12345'))localStorage.setItem('kalorii-v1-telegram-12345',JSON.stringify({profile:{sex:'m',a:30,h:180,w:80,act:1.2,goal:'keep'},nutrition:{version:1,rows:[],defaults:{rice:'boiled',pasta:'boiled',chicken:'baked'}}}));
 });
 await page.goto('/');await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));await expect(page.locator('#ai')).toBeVisible();return ai;
}
const rows=page=>page.evaluate(()=>S.log[cur()]||[]);
async function send(page,text){await page.locator('#ai').fill(text);await page.locator('.cmp .sb').click()}
async function choose(page,label){await page.locator('#nutrition-choice').getByRole('button',{name:label,exact:true}).click()}
for(const [group,name] of Object.entries(samples))test(`${group}: real input, no entry before choice, matching record edited without duplicate`,async({page})=>{
 const ai=await open(page);await send(page,name+' 150 г');await expect(page.locator('#nutrition-choice')).toContainText(group==='chicken'?'Указан сырой или готовый вес?':'Взвесили до варки или после?');expect(await rows(page)).toHaveLength(0);expect(ai).toEqual([]);
 await choose(page,group==='chicken'?'Сырой вес':'До варки');await expect.poll(async()=>(await rows(page)).length).toBe(1);
 const before=(await rows(page))[0];expect(before.weightBasis.group).toBe(group);expect(before.weightBasis.basis).toBe('raw');await expect(page.locator('.weight-basis')).toContainText(group==='chicken'?'Сырой вес':'До варки');
 await page.locator('.weight-basis button').click();await choose(page,group==='chicken'?'Готовый вес':'После варки');
 if(group==='chicken'){expect(await rows(page)).toHaveLength(1);await choose(page,'Запечённое')}
 await expect.poll(async()=>(await rows(page))[0].weightBasis.basis).toBe('cooked');
 const after=(await rows(page))[0];expect(after.id).toBe(before.id);expect(after.g).toBe(150);expect(after.m).toBe('b');expect(after.k).not.toBe(before.k);expect(await rows(page)).toHaveLength(1);expect(ai).toEqual([]);
 await expect(page.locator('#am')).not.toContainText('Сервис пока занят');
});
for(const group of ['rice','pasta','chicken'])test(`${group}: five real confirmations, sixth automatic, explicit override and persistence`,async({page})=>{
 test.setTimeout(30000);const ai=await open(page),name=samples[group];
 for(let i=1;i<=5;i++){
  await send(page,name+' 150 г');await expect(page.locator('#nutrition-choice')).toBeVisible();await choose(page,group==='chicken'?'Сырой вес':'До варки');await expect.poll(async()=>(await rows(page)).length).toBe(i);
  expect(await page.evaluate(g=>FoodWeight.count(S,g),group)).toBe(i);
 }
 await page.reload();await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));
 await send(page,name+' 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(6);expect((await rows(page))[5].weightBasis.source).toBe('habit');await expect(page.locator('.weight-basis').last()).toContainText('по привычке');
 await send(page,name+(group==='chicken'?' запечённое':' варёное')+' 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(7);expect((await rows(page))[6].weightBasis.basis).toBe('cooked');expect(await page.evaluate(g=>FoodWeight.count(S,g),group)).toBe(1);
 // Reload app without re-seeding storage: this is an actual persisted state.
 await page.evaluate(()=>{window.persistedTest=localStorage.getItem(KEY)});const persisted=await page.evaluate(()=>window.persistedTest);
 expect(JSON.parse(persisted).nutrition.weightHabits[group].confirmations).toHaveLength(1);expect(ai).toEqual([]);
});
test('cancel preserves the exact draft and leaves diary, history and streak untouched',async({page})=>{
 const ai=await open(page),text='Макароны из твёрдых сортов пшеницы\n300 гр';await send(page,text);await choose(page,'Вернуться к вводу');expect(await page.locator('#ai').evaluate(el=>ChatText.value(el))).toBe(text);expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>S.hist[hk()]||[])).toHaveLength(0);expect(await page.evaluate(()=>FoodWeight.count(S,'pasta'))).toBe(0);expect(ai).toEqual([]);
 await page.locator('.cmp .sb').click();await choose(page,'После варки');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(474);expect(ai).toEqual([]);
});
test('opposite answer resets only that family, and negative/unknown states never use AI',async({page})=>{
 const ai=await open(page);await send(page,'рис сухой 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);await send(page,'макароны сухие 300 г');await expect.poll(async()=>(await rows(page)).length).toBe(2);
 await send(page,'рис 150 г');await choose(page,'После варки');await expect.poll(async()=>(await rows(page)).length).toBe(3);
 expect(await page.evaluate(()=>[FoodWeight.habit(S,'rice').basis,FoodWeight.habit(S,'pasta').basis])).toEqual(['cooked','raw']);
 await send(page,'рис не сухой 150 г');await expect(page.locator('#nutrition-choice')).toContainText('Взвесили');expect(await rows(page)).toHaveLength(3);await choose(page,'Вернуться к вводу');
 await send(page,'куриное филе варёное 150 г');await expect(page.locator('#nutrition-choice')).toContainText('нет проверенных значений');expect(await rows(page)).toHaveLength(3);expect(ai).toEqual([]);
});
test('cooked chicken asks method before adding, and the chosen method is visible',async({page})=>{
 const ai=await open(page);await send(page,'куриное филе 200 г');await choose(page,'Готовый вес');await expect(page.locator('#nutrition-choice')).toContainText('Как приготовлено');expect(await rows(page)).toHaveLength(0);await choose(page,'Тушёное');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(302);await expect(page.locator('.weight-basis')).toContainText('Готовый вес · тушёное');expect(ai).toEqual([]);
});
test('receipt, change control and question fit narrow phones',async({page},info)=>{
 await open(page);await page.setViewportSize({width:320,height:740});await send(page,'макароны 300 г');
 await page.screenshot({path:'.wrangler/weight-question-'+info.project.name+'.png',animations:'disabled'});await choose(page,'После варки');await expect(page.locator('.weight-basis')).toContainText('После варки');expect((await rows(page))[0].k).toBe(474);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await expect.poll(()=>page.locator('.pl4 span').evaluateAll(es=>es.map(el=>+getComputedStyle(el).opacity))).toEqual([1,1,1,1]);await page.screenshot({path:'.wrangler/weight-receipt-'+info.project.name+'.png',animations:'disabled'});
});
test('several ingredients use one card and are saved together without any AI retry',async({page})=>{
 const ai=await open(page);await send(page,'Куриная грудка 200 гр, и рис 200 гр');await expect(page.locator('#nutrition-choice')).toContainText('Уточним вес продуктов');expect(await rows(page)).toHaveLength(0);
 const parts=page.locator('#nutrition-choice .weight-item');await parts.nth(0).getByRole('button',{name:'Готовый вес',exact:true}).click();await parts.nth(0).getByRole('button',{name:'Запечённое',exact:true}).click();await parts.nth(1).getByRole('button',{name:'После варки',exact:true}).click();expect(await rows(page)).toHaveLength(0);
 await choose(page,'Продолжить');await expect.poll(async()=>(await rows(page)).length).toBe(2);expect((await rows(page)).map(x=>x.k)).toEqual([330,260]);expect(ai).toEqual([]);await expect(page.locator('#am')).not.toContainText('Сервис пока занят');
});
test('unverified potato pair is blocked; the existing exact raw product still works offline',async({page})=>{
 const ai=await open(page);await send(page,'картофель 150 г');await expect(page.locator('#nutrition-choice')).toContainText('не подтверждена');expect(await rows(page)).toHaveLength(0);
 await send(page,'картофель сырой без кожуры 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(122);expect(await page.evaluate(()=>FoodWeight.count(S,'potato'))).toBe(0);expect(ai).toEqual([]);
});
test('AI parses a mixed sentence once, then all weight choices resolve without another network call',async({page})=>{
 const add=(name,grams,inputText,k,p,f,c)=>({op:'add',name,grams,inputText,kcal100:k,protein100:p,fat100:f,carbs100:c});
 const ai=await open(page,{actions:[add('Куриная грудка запечённая',200,'куриную грудку 200 г',165,31,3.6,0),add('Рис варёный',200,'рис 200 г',130,2.7,.3,28),add('Греческий йогурт',50,'греческий йогурт 50 г',70,8,2,4)],reply:'Приблизительная пищевая ценность'});
 await send(page,'Я съел куриную грудку 200 г, рис 200 г и греческий йогурт 50 г');await expect(page.locator('#nutrition-choice')).toContainText('Уточним вес продуктов');expect(await rows(page)).toHaveLength(0);expect(ai).toEqual(['dish']);
 const parts=page.locator('#nutrition-choice .weight-item');expect(await parts.count()).toBe(3);await parts.nth(0).getByRole('button',{name:'Сырой вес',exact:true}).click();await parts.nth(1).getByRole('button',{name:'После варки',exact:true}).click();await choose(page,'Продолжить');
 await expect.poll(async()=>(await rows(page)).length).toBe(3);expect(ai).toEqual(['dish']);expect((await rows(page)).map(x=>x.k)).toEqual([240,260,35]);expect(await page.evaluate(()=>FoodWeight.count(S,'chicken'))).toBe(1);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(1);expect(await page.locator('.food-retry').count()).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'.wrangler/combined-food-receipt.png',animations:'disabled'});
});
test('cancelling a combined local choice preserves multiline input and learns nothing',async({page})=>{
 const ai=await open(page),text='Куриная грудка 200 гр,\nи рис 200 гр';await send(page,text);await choose(page,'Вернуться к вводу');expect(await page.locator('#ai').evaluate(el=>ChatText.value(el))).toBe(text);expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>Object.keys(S.nutrition.weightHabits||{}))).toEqual([]);expect(ai).toEqual([]);
});
const mixedAnswer={actions:[{op:'add',name:'Рис варёный',grams:150,inputText:'рис 150 г',kcal100:130,protein100:2.7,fat100:.3,carbs100:28},{op:'add',name:'Банан',grams:100,kcal100:97,protein100:1,fat100:.3,carbs100:23}],reply:'Приблизительная пищевая ценность'};
test('returning from an AI clarification restores the draft and retires the cancelled job',async({page})=>{
 const ai=await open(page,mixedAnswer),text='рис 150 г и банан';await send(page,text);await expect(page.locator('#nutrition-choice')).toContainText('Уточним вес');await choose(page,'Вернуться к вводу');expect(await page.locator('#ai').evaluate(el=>ChatText.value(el))).toBe(text);expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>foodJobs.size)).toBe(0);expect(await page.locator('.food-retry').count()).toBe(0);expect(ai).toEqual(['dish']);
});
test('failed saving of an AI batch rolls back both foods and habits, then retries without AI',async({page})=>{
 const ai=await open(page,mixedAnswer);await send(page,'рис 150 г и банан');await expect(page.locator('#nutrition-choice')).toContainText('Уточним вес');await page.evaluate(()=>{window.originalStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw Error('synthetic storage full');return originalStorageSet.call(this,key,value)}});
 await page.locator('#nutrition-choice .weight-item').first().getByRole('button',{name:'После варки',exact:true}).click();await choose(page,'Продолжить');await expect(page.locator('#am')).toContainText('запись не сохранилась');expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(0);
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalStorageSet});await page.locator('.food-retry').click();await expect.poll(async()=>(await rows(page)).length).toBe(2);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(1);expect(ai).toEqual(['dish']);
});
test('a failed local save cannot learn a habit or leave a phantom food entry',async({page})=>{
 const ai=await open(page);await page.evaluate(()=>{const original=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw Error('synthetic storage full');return original.call(this,key,value)}});
 await send(page,'рис сырой 150 г');await page.evaluate(()=>loadHist());await expect(page.locator('#am')).toContainText('Не удалось сохранить запись');expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(0);expect(ai).toEqual([]);
});
test('repeated change activation never sends an unrelated draft or creates a duplicate',async({page})=>{
 const ai=await open(page);await send(page,'рис сырой 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);await page.locator('#ai').fill('Макароны 200 г');await page.locator('.weight-basis button').click();
 await page.evaluate(()=>{const button=[...document.querySelectorAll('#nutrition-choice button')].find(b=>b.textContent==='После варки');button.click();button.click()});
 expect(await rows(page)).toHaveLength(1);await expect(page.locator('#ai')).toHaveText('Макароны 200 г');expect((await rows(page))[0].weightBasis.basis).toBe('cooked');expect(ai).toEqual([]);
});
async function oldRequest(page,{habit=false}={}){
 await page.evaluate(habit=>{
  const id='request-old-1';S.hist[hk()]=[{r:'me',t:'макароны 300 г',task:id,thread:id},{r:'ai',lbl:id,t:'Сервис пока занят',task:id,thread:id}];
  if(habit)Nutrition.store(S).weightHabits={pasta:{basis:'cooked',confirmations:['one','two','three','four','five']}};loadHist();
 },habit);
}
test('resuming an old failed request asks locally and completes the same history without sending a draft',async({page})=>{
 const ai=await open(page);await oldRequest(page);await page.locator('#ai').fill('Творог 200 г');await page.locator('.food-retry').click();await expect(page.locator('#nutrition-choice')).toContainText('Взвесили');await expect(page.locator('#am')).not.toContainText('Сервис пока занят');expect(await rows(page)).toHaveLength(0);
 await choose(page,'После варки');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(474);expect(await page.evaluate(()=>S.hist[hk()].filter(m=>m.r==='me').length)).toBe(1);await expect(page.locator('#ai')).toHaveText('Творог 200 г');await expect(page.locator('.food-retry')).toHaveCount(0);expect(ai).toEqual([]);
});
test('an old failed request can use an established habit once without AI or new evidence',async({page})=>{
 const ai=await open(page);await oldRequest(page,{habit:true});await page.locator('.food-retry').click();await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(474);expect((await rows(page))[0].weightBasis.source).toBe('habit');expect(await page.evaluate(()=>FoodWeight.count(S,'pasta'))).toBe(5);await expect(page.locator('.food-retry')).toHaveCount(0);expect(ai).toEqual([]);
});
test('a failed resumed save rolls back diary, habits and daily snapshots before one successful retry',async({page})=>{
 const ai=await open(page);await oldRequest(page);await page.locator('.food-retry').click();
 const snapshots=await page.evaluate(()=>JSON.stringify(S.foodDays));
 await page.evaluate(()=>{window.previewStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw Error('synthetic storage full');return window.previewStorageSet.call(this,key,value)}});
 await choose(page,'После варки');await expect(page.locator('#toast')).toContainText('оставлены без изменений');expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>FoodWeight.count(S,'pasta'))).toBe(0);expect(await page.evaluate(()=>JSON.stringify(S.foodDays))).toBe(snapshots);
 await page.evaluate(()=>Storage.prototype.setItem=window.previewStorageSet);await choose(page,'После варки');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect(await page.evaluate(()=>FoodWeight.count(S,'pasta'))).toBe(1);expect(ai).toEqual([]);
});
