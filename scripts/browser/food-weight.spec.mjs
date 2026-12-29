import {test,expect} from '@playwright/test';
const samples={rice:['рис',130,365],pasta:['макароны из твердых сортов пшеницы',158,371],buckwheat:['гречка',92,346],oats:['овсяные хлопья',71,379],millet:['пшено',119,378],bulgur:['булгур',83,342],couscous:['кускус',112,376],barley:['перловая крупа',123,352],lentils:['чечевица',116,352],chickpeas:['нут',164,378],kidney:['красная фасоль',127,337],peas:['колотый горох',118,364],chicken:['куриное филе',165,120]};
const add=(name,grams=150,inputText='',values=[200,10,6,25])=>({op:'add',name,grams,inputText,kcal100:values[0],protein100:values[1],fat100:values[2],carbs100:values[3]});
const response=actions=>({actions,reply:'Приблизительная пищевая ценность; если состояние не указано, принят готовый вес.'});
async function open(page,answer=data=>response([add(data.text.replace(/\s*\d+\s*(?:грамм|гр|г).*$/u,''),150,data.text)]),id=12345){
 const ai=[];
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();
  if(url.hostname==='kalorii-ai.crytime04.workers.dev'){
   const data=route.request().postDataJSON();
   if(!['access','nutrition'].includes(data.mode))ai.push(data);
   return route.fulfill({json:data.mode==='access'?{allowed:true}:data.mode==='nutrition'?{text:'{"rows":[]}'}:{text:JSON.stringify(typeof answer==='function'?await answer(data,ai.length):answer)}});
  }return route.fulfill({body:'',contentType:'text/javascript'});
 });
 await page.addInitScript(id=>{
  window.Telegram={WebApp:{initData:'synthetic-only',initDataUnsafe:{user:{id}},colorScheme:'dark',isVersionAtLeast:()=>false,onEvent(){},ready(){},expand(){}}};
  const key='kalorii-v1-telegram-'+id;if(!localStorage.getItem(key))localStorage.setItem(key,JSON.stringify({profile:{sex:'m',a:30,h:180,w:80,act:1.2,goal:'keep'},nutrition:{version:1,rows:[],defaults:{rice:'boiled',pasta:'boiled',chicken:'baked'}}}));
 },id);
 await page.goto('/');await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));await expect(page.locator('#ai')).toBeVisible();return ai;
}
const rows=page=>page.evaluate(()=>S.log[cur()]||[]);
async function send(page,text){await page.locator('#ai').fill(text);await page.locator('.cmp .sb').click()}
async function choose(page,label){await page.locator('#nutrition-choice').getByRole('button',{name:label,exact:true}).click()}
test('three fried eggs stay whole, display one portion and survive correction and reload',async({page})=>{
 const wrong='Жареные яйца (2 с желтком, 3 без)';
 const ai=await open(page,(data,i)=>{
  const edit=i===3?{op:'edit',id:JSON.parse(data.history.at(-1).text.split('Запись выполнена: ')[1])[0].id}:{};
  return {actions:[{...add(i===1?wrong:'Жареные яйца',i===1?90:i===2?150:165,data.text,[180,13,14,1]),count:3,unitGrams:i===1?30:i===2?50:55,...edit}],reply:i===3?'Оценка':'Добавлено 3 яйца жареных (150 г)'};
 });
 await page.evaluate(n=>S.foods.push({n,id:'old-mix',custom:true,aliases:['Жареные яйца'],k:150,p:13,f:11,c:1,g:90}),wrong);
 await send(page,'3 яйца жареных.');
 await expect(page.locator('#am .rc')).toContainText('3 шт. · 150 г',{timeout:10000});
 expect(ai).toHaveLength(2);expect(ai[0].knownDishes).toEqual([]);expect(ai[1].recheck).toBe(true);
 const [first]=await rows(page);expect(first.k).toBe(270);expect(first.dishId).not.toBe('old-mix');
 await send(page,'Исправь как 3 жареных яйца, могут быть 2 с желтком и 3 без. Просто 3 жареных яйца.');
 await expect.poll(async()=>(await rows(page))[0].g).toBe(165);expect(ai).toHaveLength(3);
 await page.reload();await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));
 const saved=await rows(page);expect(saved).toHaveLength(1);expect(saved[0]).toMatchObject({id:first.id,n:'Жареные яйца',pieces:3,g:165,k:297});
 await expect(page.locator('#am .rc').last()).toContainText('3 шт. · 165 г');
 await expect(page.locator('#am .bub.ai').filter({hasText:/150 г|90 г|с желтком/})).toHaveCount(0);
});
for(const [group,[name,cooked,raw]] of Object.entries(samples))test(`${group}: AI first, exact reference after parsing, same-entry state change`,async({page})=>{
 const text=name+(group==='chicken'?' запечённое':' варёное')+' 150 г';
 const ai=await open(page,()=>response([add(text.replace(' 150 г',''),150,text)]));await send(page,text);await expect.poll(async()=>(await rows(page)).length).toBe(1);
 expect(ai.map(x=>x.mode)).toEqual(['dish']);await expect(page.locator('#nutrition-choice')).toBeHidden();
 const before=(await rows(page))[0];expect(before.k).toBe(Math.round(cooked*1.5));expect(before.weightBasis.group).toBe(group);expect(before.weightBasis.source).toBe('explicit');
 await page.locator('.weight-basis button').click();await choose(page,group==='chicken'?'Сырой вес':'До варки');expect((await rows(page))[0].k).toBe(Math.round(raw*1.5));expect((await rows(page))[0].id).toBe(before.id);expect(await rows(page)).toHaveLength(1);expect(ai).toHaveLength(1);
});
for(const group of ['rice','pasta','chicken'])test(`${group}: explicit confirmations learn habits, automatic estimates do not`,async({page})=>{
 const [name,,raw]=samples[group];const ai=await open(page,data=>response([add(name+(data.text.includes('варёное')||data.text.includes('запечённое')?(group==='chicken'?' запечённое':' варёное'):' сырой'),150,data.text)]));
 for(let i=1;i<=5;i++){await send(page,name+' сырой 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(i);expect(await page.evaluate(g=>FoodWeight.count(S,g),group)).toBe(i)}
 await page.reload();await expect(page.locator('#tabs')).toBeVisible();await page.evaluate(()=>openAdd('b'));await send(page,name+' 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(6);expect((await rows(page))[5].weightBasis.source).toBe('habit');expect((await rows(page))[5].k).toBe(Math.round(raw*1.5));expect(ai.at(-1).context).toContain('Подтверждённые привычки');
 await send(page,name+(group==='chicken'?' запечённое':' варёное')+' 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(7);expect((await rows(page))[6].weightBasis.basis).toBe('cooked');expect(await page.evaluate(g=>FoodWeight.count(S,g),group)).toBe(1);expect(ai).toHaveLength(7);
});
test('ambiguous rice, pasta and chicken go through AI without local questions or learned guesses',async({page})=>{
 const ai=await open(page,data=>response([add(data.text.replace(' 150 г','')+' готовое',150,data.text)]));
 for(const [i,name] of ['рис','макароны','куриное филе'].entries()){await send(page,name+' 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(i+1);await expect(page.locator('#nutrition-choice')).toBeHidden()}
 expect(ai).toHaveLength(3);expect(await page.evaluate(()=>Object.keys(S.nutrition.weightHabits||{}))).toEqual([]);expect((await rows(page)).every(x=>x.k>0&&!x.weightBasis)).toBe(true);
});
test('all formerly unsupported products and cooking methods reach AI without demanding user macros',async({page})=>{
 const ai=await open(page);const inputs=['Картошка тушеная 120 грамм','картофель в мундире 150 г','куриное филе варёное 150 г','куриное филе жареное 150 г','рис басмати 150 г','макароны Barilla 150 г','белая фасоль 150 г','горох зелёный 150 г'];
 for(const [i,text] of inputs.entries()){await send(page,text);await expect.poll(async()=>(await rows(page)).length).toBe(i+1);await expect(page.locator('#nutrition-choice')).toBeHidden()}
 expect(ai.map(x=>x.text)).toEqual(inputs);await expect(page.locator('#am')).not.toContainText('КБЖУ готового с упаковки');expect((await rows(page)).every(x=>x.k>0)).toBe(true);
 // The fixture estimates every serving at 150 g, including the explicit 120 g.
 expect((await rows(page))[0]).toMatchObject({g:120,k:240});
});
for(const id of [12345,12346])test(`synthetic account ${id}: wife potato request gets the same AI calculation`,async({page})=>{
 const ai=await open(page,response([add('Картошка тушеная',120,'Картошка тушеная 120 грамм',[100,2,3,16])]),id);await send(page,'Картошка тушеная 120 грамм');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(120);expect(ai).toHaveLength(1);await expect(page.locator('#nutrition-choice')).toBeHidden();
});
test('mixed chicken, rice and yogurt parse in one AI call and save together without a local gate',async({page})=>{
 const ai=await open(page,response([add('Куриная грудка запечённая',200,'куриная грудка 200 г',[165,31,3.6,0]),add('Рис варёный',200,'рис 200 г',[130,2.7,.3,28]),add('Греческий йогурт',50,'греческий йогурт 50 г',[70,8,2,4])]));
 await send(page,'куриная грудка 200 г, рис 200 г и греческий йогурт 50 г');await expect.poll(async()=>(await rows(page)).length).toBe(3);expect((await rows(page)).map(x=>x.k)).toEqual([330,260,35]);expect(ai).toHaveLength(1);await expect(page.locator('#nutrition-choice')).toBeHidden();expect(await page.evaluate(()=>FoodWeight.count(S,'chicken')+FoodWeight.count(S,'rice'))).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.screenshot({path:'.wrangler/ai-only-mixed-receipt.png',animations:'disabled'});
});
test('all-zero mince is rejected before saving and automatically retried',async({page})=>{
 const name='Постный говяжий фарш, тушеный в томатном соусе';const ai=await open(page,(_data,count)=>response([add(name,120,'',count===1?[0,0,0,0]:[180,20,9,5])]));await send(page,name+' 120 г');await expect.poll(async()=>(await rows(page)).length,{timeout:10000}).toBe(1);expect((await rows(page))[0].k).toBe(216);expect(ai).toHaveLength(2);expect((await rows(page)).every(x=>x.k>0)).toBe(true);
});
test('old zero cache cannot override a nonzero AI estimate; an ordinary saved food still reaches AI',async({page})=>{
 const name='Фарш тушеный';const ai=await open(page,response([add(name,120,'',[180,20,9,5])]));await page.evaluate(name=>{S.foods.push({id:'bad-old',n:name,k:0,p:0,f:0,c:0,g:100,custom:true,hidden:false,aliases:[name],meals:['b']});Nutrition.store(S).rows.unshift({n:name,k:0,p:0,f:0,c:0,origin:'manual',checkedAt:Date.now(),updatedAt:Date.now()})},name);
 await send(page,name+' 120 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(216);expect(ai).toHaveLength(1);
});
test('a manual recipe keeps its values after AI parsing, and bare weight edits retain the same ID',async({page})=>{
 const ai=await open(page,response([add('Домашние хачапури',120,'',[280,10,12,33])]));await page.evaluate(()=>{S.foods.push({id:'manual-home',n:'Домашние хачапури',k:220,p:10,f:8,c:26,g:100,custom:true,hidden:false,aliases:['Домашние хачапури'],meals:['b']})});await send(page,'Домашние хачапури 120 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);const id=(await rows(page))[0].id;expect((await rows(page))[0].k).toBe(264);await send(page,'60 г');await expect.poll(async()=>(await rows(page))[0].g).toBe(60);expect((await rows(page))[0].id).toBe(id);expect((await rows(page))[0].k).toBe(132);expect(await rows(page)).toHaveLength(1);expect(ai).toHaveLength(1);
});
test('a failed AI save rolls back the diary and habit, then retries the validated response once',async({page})=>{
 const text='рис варёный 150 г',ai=await open(page,response([add('Рис варёный',150,text,[130,2.7,.3,28])]));const previous=await page.evaluate(()=>{window.originalStorageSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key===KEY)throw Error('synthetic storage full');return originalStorageSet.call(this,key,value)};return JSON.stringify(S.foodDays)});
 await send(page,text);await expect(page.locator('#am')).toContainText('запись не сохранилась');expect(await rows(page)).toHaveLength(0);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(0);expect(await page.evaluate(()=>JSON.stringify(S.foodDays))).toBe(previous);
 await page.evaluate(()=>{Storage.prototype.setItem=window.originalStorageSet});await page.locator('.food-retry').click();await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(195);expect(await page.evaluate(()=>FoodWeight.count(S,'rice'))).toBe(1);expect(ai).toHaveLength(1);
});
test('an old failed request resumes through AI without sending an unrelated draft or adding another message',async({page})=>{
 const ai=await open(page,response([add('Картошка тушеная',120,'',[100,2,3,16])]));await page.evaluate(()=>{const id='request-old-1';S.hist[hk()]=[{r:'me',t:'Картошка тушеная 120 грамм',task:id,thread:id},{r:'ai',lbl:id,t:'Сервис пока занят',task:id,thread:id}];loadHist()});await page.locator('#ai').fill('Творог 200 г');await page.locator('.food-retry').click();await expect.poll(async()=>(await rows(page)).length).toBe(1);expect(ai[0].text).toBe('Картошка тушеная 120 грамм');expect(await page.evaluate(()=>S.hist[hk()].filter(m=>m.r==='me').length)).toBe(1);await expect(page.locator('#ai')).toHaveText('Творог 200 г');await expect(page.locator('.food-retry')).toHaveCount(0);
});
test('a missing local reference file still allows an AI estimate',async({page})=>{
 const ai=await open(page,response([add('Рис варёный',150,'рис варёный 150 г',[130,2.7,.3,28])]));await page.evaluate(()=>{globalThis.FoodWeightSeed=[]});await send(page,'рис варёный 150 г');await expect.poll(async()=>(await rows(page)).length).toBe(1);expect((await rows(page))[0].k).toBe(195);expect(ai).toHaveLength(1);await expect(page.locator('#nutrition-choice')).toBeHidden();
});

async function simulatedErrors(page){
 await open(page);
 const requests=[];
 await page.route('https://kalorii-ai.crytime04.workers.dev/**',async route=>{
  const payload=route.request().postDataJSON();
  if(payload.mode!=='dish')return route.fallback();
  requests.push(payload);
  if(requests.length===3)return route.fulfill({json:{text:JSON.stringify(response([add('Бейглы',420)]))}});
  return route.fulfill({status:502,json:{error:'ai_request',retryable:false,details:'private-fixture',diagnostics:[
   {provider:'Groq',model:'openai/gpt-oss-20b',http:200,ms:302,reason:requests.length===1?'missing_protein':'truncated',raw:payload.text},
   {provider:'Gemini',model:'gemini-3.5-flash-lite',http:400,ms:510,reason:'schema_complex'},
   {provider:'private-fixture',model:payload.text,reason:'private-fixture'}
  ]}});
 });
 return requests;
}
test('error report is per food, copied only on demand, and disappears on a successful retry',async({page})=>{
 const requests=await simulatedErrors(page);
 await page.evaluate(()=>{window.reports=[];Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.reports.push(text)}})});
 const copy=page.getByRole('button',{name:'Скопировать диагностику'});
 await send(page,'Бейглы 420 гр');await expect(copy).toHaveCount(1);
 await send(page,'Груша 180 г');await expect(copy).toHaveCount(2);
 expect(requests.every(x=>x.diagnostics===1)).toBeTruthy();
 expect(await page.evaluate(()=>window.reports.length)).toBe(0);
 await copy.first().click();await copy.last().click();
 const reports=await page.evaluate(()=>window.reports);
 expect(reports).toHaveLength(2);expect(reports[0]).toContain('нет данных о белках');
 expect(reports[1]).toContain('предел длины');expect(reports[1]).not.toContain('нет данных о белках');
 expect(reports[0]).toContain('слишком сложная схема');expect(reports[0]).toContain('HTTP 400');
 expect(reports.join('')).not.toMatch(/Бейглы|Груша|private-fixture|synthetic-only|request-/);
 expect(await page.evaluate(()=>JSON.stringify(S.hist))).not.toContain('диагностика 1');
 expect(requests).toHaveLength(2);expect(await rows(page)).toHaveLength(0);
 await page.locator('.food-retry').first().click();
 await expect(page.locator('#am .rc')).toContainText('420 г');
 await expect(copy).toHaveCount(1);
 expect(await rows(page)).toHaveLength(1);expect(requests).toHaveLength(3);
});
test('blocked clipboard offers a selectable read-only report without sending data',async({page})=>{
 const requests=await simulatedErrors(page);
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw Error('denied')}}})&&true);
 await send(page,'Бейглы 420 гр');
 await page.getByRole('button',{name:'Скопировать диагностику'}).click();
 const field=page.getByRole('textbox',{name:'Диагностика ошибки'});
 await expect(field).toBeVisible();expect(await field.inputValue()).toContain('Groq');
 expect(await field.evaluate(el=>el.readOnly&&el.selectionStart===0&&el.selectionEnd===el.value.length)).toBeTruthy();
 expect(requests).toHaveLength(1);expect(await rows(page)).toHaveLength(0);
});
