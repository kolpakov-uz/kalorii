import {test,expect} from '@playwright/test';
const deferred=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve}};
const message='40 г кремчиза\nБез хлеба 🧀';
async function open(page,{telegram=true,ownKb=false,coach=false,handleApi=null}={}){
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());if(url.hostname==='127.0.0.1')return route.continue();
  if(url.hostname==='kalorii-ai.crytime04.workers.dev'){
   const data=route.request().postDataJSON()||{};
   if(handleApi&&!['access','nutrition'].includes(data.mode))return route.fulfill(await handleApi(data));
   return route.fulfill({json:data.mode==='access'?{allowed:true}:data.mode==='nutrition'?{text:'{"rows":[]}'}:{text:'{"actions":[],"reply":"Тестовый ответ тренера"}'}});
  }
  return route.fulfill({body:'',contentType:'text/javascript'});
 });
 await page.addInitScript(({telegram,ownKb,message})=>{
  if(telegram)window.Telegram={WebApp:{initData:'test-only',initDataUnsafe:{user:{id:12345}},colorScheme:'dark',isVersionAtLeast:()=>false,onEvent(){},ready(){},expand(){}}};
  const day=new Date().toLocaleDateString('sv');
  localStorage.setItem(telegram?'kalorii-v1-telegram-12345':'kalorii-v1',JSON.stringify({profile:{sex:'m',a:30,h:180,w:80,act:1.2,goal:'keep'},weights:[{d:day,w:80}],ownKb,nutrition:{version:1,rows:[],defaults:{}},hist:{[day+'|b']:[{r:'me',t:message},{r:'ai',t:'Записано 40 г кремчиза.'}]},chat:[{role:'user',content:message},{role:'assistant',content:'Тестовый ответ тренера'}]}));
 },{telegram,ownKb,message});
 await page.goto('/');await expect(page.locator('#tabs')).toBeVisible();
 await page.evaluate(coach=>coach?go('coach'):openAdd('b'),coach);
 await expect(page.locator(coach?'#ci':'#ai')).toBeVisible();
}
test('native input selection replaces just the selected words and keeps the phone keyboard',async({page})=>{
 await open(page);const input=page.locator('#ai');await input.fill('Творог 200 г 🧀');
 await input.evaluate(el=>{const text=el.firstChild,selection=getSelection(),range=document.createRange();range.setStart(text,7);range.setEnd(text,10);selection.removeAllRanges();selection.addRange(range)});
 await page.keyboard.type('250');await expect(input).toHaveText('Творог 250 г 🧀');await expect(page.locator('#vk')).toHaveCount(0);
});
test('the dialog does not cancel native selection gestures in the editor or messages',async({page})=>{
 await open(page);await page.locator('#ai').fill('Текст для выделения');
 for(const selector of ['#ai','#am .bub.me'])expect(await page.locator(selector).evaluate(el=>{const event=new Event('touchmove',{bubbles:true,cancelable:true});el.dispatchEvent(event);return event.defaultPrevented})).toBe(false);
});
test('an incoming diary update preserves selection in an existing message',async({page})=>{
 await open(page);await page.waitForTimeout(100);
 await page.locator('#am .message-native').evaluate(el=>{el.focus();el.select()});
 expect(await page.locator('#am .message-native').evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe(message);
 await page.evaluate(()=>{S.hist[hk()].push({r:'ai',t:'Дополнительный ответ'});loadHist()});
 expect(await page.locator('#am .message-native').evaluate(el=>document.activeElement===el&&el.value.slice(el.selectionStart,el.selectionEnd))).toBe(message);
});
async function selectAndCopy(page,locator,start,end){
 await locator.evaluate((el,{start,end})=>{const field=el.matches('textarea')?el:el.querySelector('textarea');if(field){field.focus();field.setSelectionRange(start??0,end??field.value.length);return}const range=document.createRange();if(start==null)range.selectNodeContents(el);else{range.setStart(el.firstChild,start);range.setEnd(el.firstChild,end)}const selection=getSelection();selection.removeAllRanges();selection.addRange(range)},{start,end});
 await page.keyboard.press('Control+c');
}
async function captureCopy(page){await page.evaluate(()=>{window.copied=[];document.addEventListener('copy',event=>{const field=document.activeElement,text=field?.matches('.message-native')?field.value.slice(field.selectionStart,field.selectionEnd):getSelection().toString();window.copied.push(text);event.clipboardData.setData('text/plain',text);event.preventDefault()})})}
test('sent text copies natively with lines and emoji without message buttons',async({page})=>{
 await open(page);await captureCopy(page);await expect(page.locator('[data-copy-message],.msg-copy,.msg-tools')).toHaveCount(0);
 await selectAndCopy(page,page.locator('#am .bub.me .message-text'));
 await expect.poll(()=>page.evaluate(()=>window.copied)).toEqual([message]);
});
test('native copying uses only the selected text fragment',async({page})=>{
 await open(page);await captureCopy(page);await selectAndCopy(page,page.locator('#am .bub.me .message-text'),5,13);
 await expect.poll(()=>page.evaluate(()=>window.copied)).toEqual(['кремчиза']);
});
test('sent messages use a native readonly control without entering composer layout',async({page})=>{
 await open(page);const field=page.locator('#am .message-native');await expect(field).toHaveValue(message);await expect(field).toHaveAttribute('readonly','');await expect(field).toHaveAttribute('inputmode','none');
 await field.click();await expect(field).toBeFocused();await page.keyboard.type('НЕ МЕНЯТЬ');await expect(field).toHaveValue(message);await expect(page.locator('.food-dialog')).not.toHaveClass(/typing/);await expect(page.locator('#vk')).toHaveCount(0);
});
test('double click selects one word and emits the native copy event with that selection',async({page})=>{
 await open(page);await captureCopy(page);const field=page.locator('#am .message-native');const position=await field.evaluate(el=>{const style=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');ctx.font=style.font;return {x:ctx.measureText('40 г кре').width,y:parseFloat(style.lineHeight)/2}});await field.dblclick({position});expect(await field.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe('кремчиза');await page.keyboard.press('Control+c');await expect.poll(()=>page.evaluate(()=>window.copied)).toEqual(['кремчиза']);
});
test('a word selected by double click copies into the composer using the actual clipboard',async({page,browserName})=>{
 // Bundled WebKit 2388 on this Windows runner also pastes an empty string on
 // a bare page containing just two textareas. This transport test needs a
 // supported host; selection/copy events remain covered above on WebKit.
 test.skip(process.platform==='win32'&&browserName==='webkit','Windows WebKit clipboard transport fails on a standalone textarea baseline; requires macOS/iPhone verification.');
 await open(page);const field=page.locator('#am .message-native');const position=await field.evaluate(el=>{const style=getComputedStyle(el),ctx=document.createElement('canvas').getContext('2d');ctx.font=style.font;return {x:ctx.measureText('40 г кре').width,y:parseFloat(style.lineHeight)/2}});await field.dblclick({position});
 expect(await field.evaluate(el=>el.value.slice(el.selectionStart,el.selectionEnd))).toBe('кремчиза');
 await page.bringToFront();await expect(field).toBeFocused();await page.keyboard.press('Control+c');await page.locator('#ai').click();await expect(page.locator('#ai')).toBeFocused();await page.keyboard.press('Control+v');await expect(page.locator('#ai')).toHaveText('кремчиза');
});
test('selection in an older message survives viewport focus and incoming replies without jumping down',async({page})=>{
 await open(page);await page.evaluate(()=>{S.hist[hk()]=Array.from({length:22},(_,i)=>({r:'me',t:'Блюдо '+i+' с длинным описанием для проверки прокрутки'}));loadHist()});
 const field=page.locator('#am .message-native').first();await field.scrollIntoViewIfNeeded();await field.click();await field.evaluate(el=>el.setSelectionRange(6,7));
 const before=await page.locator('#am').evaluate(el=>el.scrollTop);
 await page.evaluate(()=>{S.hist[hk()].push({r:'ai',t:'Новый ответ'});loadHist();fixVV()});
 await expect(field).toBeFocused();expect(await field.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([6,7]);expect(await page.locator('#am').evaluate(el=>el.scrollTop)).toBeCloseTo(before,0);
});
test('photo captions stay separate from images and keep exact punctuation and line breaks',async({page})=>{
 await open(page);const text='40 г & "сыр"\n<продукт> 🧀';
 await page.evaluate(text=>{S.hist[hk()]=[{r:'me',t:text,img:'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs='}];loadHist()},text);
 await expect(page.locator('#am .bub.me > img')).toHaveCount(1);await expect(page.locator('#am .message-native')).toHaveValue(text);await expect(page.locator('#am .message-select')).toHaveAttribute('data-text',text);
 const dimensions=await page.locator('#am .message-native').evaluate(el=>({height:el.clientHeight,scroll:el.scrollHeight}));expect(dimensions.height).toBeGreaterThan(0);expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.height+1);
});
test('native message fields fit short, wrapped and long words at phone widths',async({page},testInfo)=>{
 await open(page);const texts=['Бокал полусладкого вина.','Я съел 200 г творога 1% и ещё два варёных яйца. Это мой завтрак.','Первая строка\nВторая строка с эмодзи 🧀','я'.repeat(90)];
 await page.evaluate(texts=>{S.hist[hk()]=texts.map(t=>({r:'me',t}));loadHist()},texts);
 for(const width of [320,390]){
  await page.setViewportSize({width,height:844});
  const metrics=await page.locator('#am .message-native').evaluateAll(fields=>fields.map(el=>({height:el.clientHeight,scroll:el.scrollHeight,width:el.clientWidth,content:el.scrollWidth})));
  for(const m of metrics){expect(m.height).toBeGreaterThan(0);expect(m.scroll).toBeLessThanOrEqual(m.height+1);expect(m.content).toBeLessThanOrEqual(m.width+1)}
 }
 await page.screenshot({path:'.wrangler/native-selection-'+testInfo.project.name+'.png',animations:'disabled'});
});
test('the native message context menu is not intercepted',async({page})=>{
 await open(page);const prevented=await page.locator('#am .bub.me .message-text').evaluate(el=>{const event=new MouseEvent('contextmenu',{bubbles:true,cancelable:true});el.dispatchEvent(event);return event.defaultPrevented});expect(prevented).toBe(false);
});
async function ownMenu(page,clipboard){
 await open(page,{telegram:false,ownKb:true});await page.locator('#ai').evaluate(el=>el.textContent='Тестовый текст');await page.locator('#ai').click();
 await page.evaluate(clipboard=>{window.copied=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{if(clipboard==='denied')throw Error('denied');window.copied.push(text);if(clipboard==='changed'){BUF.push('!');kbRender(KT,BUF)}},readText:async()=> 'я'.repeat(600)+' 🍲'}});if(clipboard==='denied')document.execCommand=()=>false;SS=0;SE=4;CP=4;kbRender(KT,BUF);showMenu(80,350)},clipboard);
}
test('custom keyboard never cuts the selected text when copying is denied',async({page})=>{
 await ownMenu(page,'denied');await page.getByRole('button',{name:'Вырезать',exact:true}).click();await expect(page.locator('#toast')).toContainText('Текст оставлен без изменений');await expect(page.locator('#ai')).toHaveText('Тестовый текст');
});
test('custom keyboard cuts once after a successful copy',async({page})=>{
 await ownMenu(page,'ok');await page.getByRole('button',{name:'Вырезать',exact:true}).click();await expect(page.locator('#ai')).toHaveText('овый текст');expect(await page.evaluate(()=>window.copied)).toEqual(['Тест']);
});
test('typing during asynchronous copy cannot cut a different range',async({page})=>{
 await ownMenu(page,'changed');await page.getByRole('button',{name:'Вырезать',exact:true}).click();await expect(page.locator('#ai')).toHaveText('Тестовый текст!');await expect(page.locator('#toast')).toContainText('Повторите вырезание');
});
test('custom paste preserves long text, emoji and the unselected suffix',async({page})=>{
 await ownMenu(page,'ok');await page.getByRole('button',{name:'Вставить',exact:true}).click();await expect(page.locator('#ai')).toHaveText('я'.repeat(600)+' 🍲овый текст');
});
test('a vertical scroll does not open the custom selection menu',async({page})=>{
 await open(page,{telegram:false,ownKb:true});await page.locator('#ai').click();await page.locator('#ai').dispatchEvent('pointerdown',{pointerId:8,clientX:100,clientY:400});await page.locator('#ai').dispatchEvent('pointermove',{pointerId:8,clientX:100,clientY:450});await page.waitForTimeout(550);await expect(page.locator('#cmenu')).toHaveCount(0);
});
test('system keyboard remains available when the custom keyboard is disabled',async({page})=>{
 await open(page,{telegram:false,ownKb:false});await expect(page.locator('#ai')).toHaveAttribute('contenteditable','plaintext-only');await page.locator('#ai').click();await expect(page.locator('#vk')).toHaveCount(0);
});
test('Telegram always uses the native editor even with a saved custom-keyboard preference',async({page})=>{
 await open(page,{telegram:true,ownKb:true});await expect(page.locator('#ai')).toHaveAttribute('contenteditable','plaintext-only');await page.locator('#ai').click();await expect(page.locator('#vk')).toHaveCount(0);
});
test('live and restored coach messages support native copy without buttons',async({page})=>{
 await open(page,{coach:true});await captureCopy(page);await expect(page.locator('[data-copy-message],.msg-copy')).toHaveCount(0);
 await selectAndCopy(page,page.locator('#chat .bub.me .message-text'));await expect.poll(()=>page.evaluate(()=>window.copied)).toEqual([message]);
 await page.locator('#ci').fill('Привет 💪\nКак дела?');await page.locator('.send').getByRole('button',{name:'Отправить',exact:true}).click();
 await expect(page.locator('#chat .bub.ai').last()).toContainText('Тестовый ответ тренера');await expect(page.locator('[data-copy-message],.msg-copy')).toHaveCount(0);
 await selectAndCopy(page,page.locator('#chat .bub.me .message-text').last());await expect.poll(()=>page.evaluate(()=>window.copied.at(-1))).toBe('Привет 💪\nКак дела?');
});
async function record(page,id='ai'){
 await page.evaluate(()=>{
  window.voiceStops=0;
  class Recorder{
   static isTypeSupported(){return true}
   constructor(){this.state='inactive';this.mimeType='audio/mp4'}
   start(){this.state='recording'}
   stop(){this.state='inactive';window.voiceStops++;queueMicrotask(()=>{this.ondataavailable({data:new Blob(['test audio'])});this.onstop()})}
  }
  window.MediaRecorder=Recorder;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:async()=>({getTracks:()=>[{stop(){}}]})}});
  voiceEncode=async()=>['synthetic-audio'];
 });
 await page.locator(`[data-voice="${id}"]`).click();await expect(page.locator(`[data-voice="${id}"]`)).toHaveClass(/recording/);await page.evaluate(()=>VOICE.started-=1000);
}
const foodAnswer={text:JSON.stringify({actions:[{op:'add',name:'Творог 1%',grams:200,kcal100:80,protein100:16,fat100:1,carbs100:3}],reply:'Добавлено'})};
test('recording enables send and a double activation transcribes and counts one message',async({page})=>{
 const gate=deferred(),requests=[];await open(page,{handleApi:async data=>{requests.push(data);return {json:data.mode==='transcribe'?await gate.promise:foodAnswer}}});await record(page);
 const send=page.locator('.cmp .sb');await expect(send).toBeEnabled();await expect(send).toHaveAttribute('aria-label','Распознать и отправить');await send.click();await expect(send).toBeDisabled();await send.dispatchEvent('click');
 await expect.poll(()=>requests.length).toBe(1);gate.resolve({text:'Творог 1% 200 г'});
 await expect.poll(()=>requests.map(r=>r.mode)).toEqual(['transcribe','dish']);await expect.poll(()=>page.evaluate(()=>S.log[cur()]?.length)).toBe(1);expect(await page.evaluate(()=>S.log[cur()][0].g)).toBe(200);expect(await page.evaluate(()=>window.voiceStops)).toBe(1);await expect(page.getByRole('button',{name:'Уточнить блюдо',exact:true})).toHaveCount(0);
});
test('the microphone stop leaves an editable transcript and does not count anything',async({page})=>{
 const requests=[];await open(page,{handleApi:async data=>{requests.push(data);return {json:{text:'Творог 1% 200 г'}}}});await record(page);await page.locator('[data-voice="ai"]').click();await expect(page.locator('#ai')).toHaveText('Творог 1% 200 г');expect(requests.map(r=>r.mode)).toEqual(['transcribe']);expect(await page.evaluate(()=>S.log[cur()]?.length||0)).toBe(0);
});
test('send requested while transcription is pending reuses the same audio request',async({page})=>{
 const gate=deferred(),requests=[];await open(page,{handleApi:async data=>{requests.push(data);return {json:data.mode==='transcribe'?await gate.promise:foodAnswer}}});await record(page);await page.locator('[data-voice="ai"]').click();await expect.poll(()=>requests.length).toBe(1);await page.locator('.cmp .sb').click();gate.resolve({text:'Творог 1% 200 г'});await expect.poll(()=>requests.map(r=>r.mode)).toEqual(['transcribe','dish']);
});
test('uncertain recognition stays in the field instead of automatic calculation',async({page})=>{
 const requests=[];await open(page,{handleApi:async data=>{requests.push(data);return {json:{text:'Творог 200 г',reviewRequired:true}}}});await record(page);await page.locator('.cmp .sb').click();await expect(page.locator('#ai')).toHaveText('Творог 200 г');await expect(page.locator('#toast')).toContainText('Проверьте текст');expect(requests.map(r=>r.mode)).toEqual(['transcribe']);
});
test('voice send also submits exactly one question to the coach',async({page})=>{
 const requests=[];await open(page,{coach:true,handleApi:async data=>{requests.push(data);return {json:data.mode==='transcribe'?{text:'Разбери мой день'}:{text:'{"actions":[],"reply":"Тестовый ответ тренера"}'}}}});await record(page,'ci');await page.locator('.send .sb').click();await expect.poll(()=>requests.map(r=>r.mode)).toEqual(['transcribe','chat']);await expect(page.locator('#chat .bub.me').last()).toContainText('Разбери мой день');
});
