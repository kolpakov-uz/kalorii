import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {foodRequest} from '../worker/food.js';
import worker from '../worker/index.js';
import {telegramEnvFixture,telegramPayload} from './telegram-fixture.mjs';

const fullImage=Buffer.from('full-resolution-photo-fixture').toString('base64');
const thumbnail=Buffer.from('saved-thumbnail-fixture').toString('base64');
const estimate={actions:[{op:'add',name:'Вафли с начинкой',grams:50,kcal100:460,protein100:6,fat100:22,carbs100:60}],reply:'КБЖУ оценены по фото'};
const html=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf("let meal='b';"),html.indexOf('function openAdd('));
const date='2026-11-11';

function setup(initial={},nutrition=false) {
  const state={log:{},hist:{},foods:[],dc:{},...initial};
  const fields={
    '#ai':{textContent:'',innerHTML:'',dataset:{},focus(){},closest(){return {querySelector(){return {disabled:false}}}}},
    '#pv':{innerHTML:''},'#am':{scrollTop:0},'#mn':{hidden:true}
  };
  const requests=[];
  const bubbles=[];
  const snapshots=[],progress=[];
  let response=estimate;
  const context=vm.createContext({
    S:state,R:Math.round,VOICE:null,cur:()=>date,today:()=>date,
    items:day=>state.log[day]||[],$:selector=>fields[selector],
    MEALS:[['b','Завтрак'],['l','Обед'],['d','Ужин'],['s','Перекус']],
    save(){snapshots.push(JSON.parse(JSON.stringify(state)))},render(){},saveFood(){},kbFlush(){},kbSync(){},toast(){},esc:value=>value,
    hasAPI:()=>true,allFoods:()=>[],AbortController,clearTimeout(){},setTimeout:(callback,delay)=>{if(delay!==45000)callback();return 1},
    document:{getElementById:id=>fields['#'+id]||bubbles.find(bubble=>bubble.id===id)||null},
    callAPI:async(request,options)=>{requests.push(JSON.parse(JSON.stringify(request)));const next=typeof response==='function'?await response(request,options,requests.length):response;if(next instanceof Error)throw next;return typeof next==='string'?next:JSON.stringify(next)}
  });
  vm.runInContext(fs.readFileSync(new URL('../food-request.js',import.meta.url),'utf8'),context);
  vm.runInContext(fs.readFileSync(new URL('../food-tasks.js',import.meta.url),'utf8'),context);
  vm.runInContext(fs.readFileSync(new URL('../dish-catalog.js',import.meta.url),'utf8'),context);
  vm.runInContext(fs.readFileSync(new URL('../food-check.js',import.meta.url),'utf8'),context);
  if(nutrition){vm.runInContext(fs.readFileSync(new URL('../nutrition.js',import.meta.url),'utf8'),context);context.NutritionUI={schedule(){},cancel(){},requestChoice(){return false}};}
  vm.runInContext(html.slice(html.indexOf('function saveFood('),html.indexOf('\nlet UNDO=',html.indexOf('function saveFood('))),context);
  context.testBubble=()=>{let markup='';const bubble={textContent:'',get innerHTML(){return markup},set innerHTML(value){markup=value;progress.push(value)}};bubbles.push(bubble);return bubble};
  vm.runInContext(source,context);
  const run=code=>vm.runInContext(code,context);
  run(`thumb=async()=>${JSON.stringify('data:image/jpeg;base64,'+thumbnail)};shrink=async()=>${JSON.stringify(fullImage)};am=testBubble;think=()=>()=>{}`);
  return {
    state,requests,run,context,snapshots,progress,
    preparationUI(){fields['#nutrition-choice']={hidden:true,innerHTML:'',dataset:{}};context.PrivateAccess={allowed:false};vm.runInContext(fs.readFileSync(new URL('../nutrition-ui.js',import.meta.url),'utf8'),context);return fields['#nutrition-choice']},
    reply(value){response=value},
    async send(text,photo=false){fields['#ai'].textContent=text;context.file=photo?{name:'waffle.jpg'}:null;run('AF=file');await run('sendFood()')},
    entries:()=>state.log[date]||[]
  };
}
const pictures=body=>body.contents.flatMap(turn=>turn.parts.filter(part=>part.inlineData).map(part=>part.inlineData));

const plainEggs={op:'add',name:'Жареные яйца',count:3,unitGrams:50,grams:150,kcal100:180,protein100:13,fat100:14,carbs100:1};
const mixedEggs='Жареные яйца (2 с желтком, 3 без)';
const eggCorrection='Исправь как 3 жареных яйца, могут быть 2 с желтком и 3 без. Просто 3 жареных яйца.';
test('plain counted eggs cannot inherit a previous yolk split, stale alias, portions or manual macros',async()=>{
 const saved={id:'special',n:mixedEggs,aliases:['Жареные яйца','3 яйца жареных.'],k:150,p:13,f:11,c:1,g:90,custom:true};
 const x=setup({foods:[saved]},true);
 x.reply((_r,_o,count)=>({actions:[count===1?{...plainEggs,name:mixedEggs,grams:90,count:5,unitGrams:18}:{...plainEggs,foodId:'special'}],reply:'Добавлено 3 яйца жареных (150 г)'}));
 await x.send('3 яйца жареных.');
 assert.equal(x.requests.length,2);assert.deepEqual(x.requests[0].knownDishes,[]);assert.equal(x.requests[1].recheck,true);
 const [e]=x.entries();assert.equal(x.entries().length,1);assert.notEqual(e.dishId,'special');
 assert.deepEqual([e.n,e.pieces,e.g,e.k,e.p,e.f,e.c],['Жареные яйца',3,150,270,20,21,2]);assert.equal(saved.k,150);
 assert.ok(x.snapshots.every(s=>(s.log[date]||[]).every(item=>item.g===150)));
 await x.send('120 г');assert.equal(e.g,120);assert.equal(e.pieces,undefined);assert.equal(x.requests.length,2);
 assert.doesNotMatch(x.run('msgHtml(S.hist[hk()][1])'),/150 г|3 шт|желтком/);
 await x.send('3 яйца жареных.');assert.equal(x.entries()[1].dishId,e.dishId);
 assert.equal(x.state.foods.length,2);
});
test('old toppings, excluded ingredients and saved variants cannot leak into the current dish',async()=>{
 for(const [text,wrong,expected] of [['Омлет 150 г','Омлет с сыром','Омлет'],['Кофе без сахара 150 г','Кофе с сахаром','Кофе без сахара']]){
  const x=setup({foods:[{id:'other',n:wrong,aliases:[expected],custom:true,k:300,p:10,f:22,c:15}]},true);
  x.reply((_r,_o,i)=>({actions:[{op:'add',name:i===1?wrong:expected,foodId:'other',grams:150,kcal100:120,protein100:10,fat100:8,carbs100:2}],reply:'Оценка'}));
  await x.send(text);assert.equal(x.requests.length,2);assert.deepEqual(x.requests[0].knownDishes,[]);
  assert.equal(x.entries().length,1);assert.notEqual(x.entries()[0].dishId,'other');assert.equal(x.entries()[0].k,180);
 }
});
test('an explicit single weight is recomputed without paying for another model response',async()=>{
 const x=setup({},true);
 x.reply({actions:[{op:'add',name:'Картофель тушёный',grams:150,kcal100:100,protein100:2,fat100:3,carbs100:16}],reply:'Оценка'});
 await x.send('Картофель тушёный 120 г');
 assert.equal(x.requests.length,1);assert.deepEqual(x.entries().map(e=>[e.g,e.k]),[[120,120]]);
});
test('per-piece weights, decimals, percentages and requested exclusions retain their meaning',async()=>{
 const x=setup({},true);
 x.reply((_r,_o,i)=>({actions:[{...plainEggs,name:'Сырники',count:2,unitGrams:75,grams:i===1?75:150}],reply:'Оценка'}));
 await x.send('Сырники 2 шт. по 75 г');assert.equal(x.requests.length,2);assert.equal(x.entries()[0].g,150);assert.equal(x.entries()[0].pieces,2);
 assert.equal(x.run("FoodCheck.portion('0,2 кг творога 1%').weight"),200);
 assert.equal(x.run("FoodCheck.portion('половина порции 200 г').weight"),0);
 assert.equal(x.run("FoodCheck.sameRecipe('Яйца без желтка','Яйца жареные')"),false);
});
test('a correction quoting an old composition requires one full edit and recalculates the same record',async()=>{
 const e={id:'old-entry',m:'b',n:mixedEggs,g:90,k:135,p:12,f:10,c:1},key=date+'|b';
 const x=setup({log:{[date]:[e]},hist:{[key]:[{r:'me',t:'3 яйца жареных.'},{r:'ai',lbl:'Добавлено',ids:[e.id],t:'Добавлено 3 яйца жареных (150 г)'}]}},true);
 x.reply((_r,_o,count)=>({actions:[count===1?plainEggs:count===2?{op:'edit',id:e.id,name:plainEggs.name,grams:150,count:3,unitGrams:50}:{...plainEggs,op:'edit',id:e.id}],reply:'Приблизительная пищевая ценность'}));
 await x.send(eggCorrection);
 assert.equal(x.requests.length,3);assert.deepEqual(x.requests[0].knownDishes,[]);
 assert.doesNotMatch(x.requests[0].history.at(-1).text,/Добавлено 3 яйца/);
 assert.equal(x.entries().length,1);assert.equal(e.id,'old-entry');
 assert.deepEqual([e.n,e.g,e.pieces,e.k],[plainEggs.name,150,3,270]);assert.equal(x.state.hist[key].at(-1).lbl,'Исправлено');
});
test('contradictory quantity, weight, totals or gross energy mismatch are retried before writing once',async()=>{
 for(const [bad,reply] of [
  [{count:5,unitGrams:30},''],[{unitGrams:30},''],[{name:'Яйца жареные 5 шт.'},''],
  [{grams:90,unitGrams:30},'Добавлено 3 яйца жареных (150 г)'],[{kcal:135},''],[{kcal100:10},'']
 ]){
  const x=setup({},true);
  x.reply((_r,_o,i)=>({actions:[i===1?{...plainEggs,...bad}:plainEggs],reply:i===1?reply:'Оценка'}));
  await x.send('Три жареных яйца');
  assert.equal(x.requests.length,2,JSON.stringify(bad));assert.equal(x.entries().length,1);assert.equal(x.entries()[0].k,270);
 }
});
test('a complete mixed request uses literal portions, repeats as a unit and never stores the rejected part',async()=>{
 const x=setup({},true),rice={op:'add',name:'Рис варёный',inputText:'рис 100 г',grams:100,kcal100:130,protein100:3,fat100:.3,carbs100:28};
 x.reply((_r,_o,count)=>({actions:[{...plainEggs,inputText:'3 яйца жареных'}, {...rice,grams:count===1?150:100}],reply:'Оценка'}));
 await x.send('3 яйца жареных и рис 100 г');
 assert.equal(x.requests.length,2);assert.deepEqual(x.entries().map(e=>[e.g,e.k,e.pieces]),[[150,270,3],[100,130,undefined]]);
 assert.ok(x.snapshots.every(s=>!s.log[date]?.length||s.log[date].length===2));
});
test('an explicitly requested yolk split remains possible and unrelated recipe IDs cannot override a new meal',async()=>{
 const x=setup({foods:[{id:'special',n:'Омлет с сыром',custom:true,k:300,p:10,f:25,c:6}]},true);
 x.reply({actions:[{...plainEggs,name:mixedEggs,count:5,unitGrams:30}],reply:'Оценка'});
 await x.send('Жареные яйца, 2 с желтком и 3 без');assert.equal(x.entries()[0].n,mixedEggs);
 x.reply({actions:[{...plainEggs,name:'Омлет',foodId:'special'}],reply:'Оценка'});
 await x.send('Омлет 150 г');assert.deepEqual(x.requests.at(-1).knownDishes,[]);
 assert.equal(x.entries().at(-1).k,270);assert.notEqual(x.entries().at(-1).dishId,'special');
});
test('repeated invalid estimates leave the diary and all saved recipes untouched',async()=>{
 const x=setup({},true);x.reply({actions:[{...plainEggs,name:mixedEggs}],reply:'Оценка'});
 await x.send('3 яйца жареных.');assert.equal(x.requests.length,3);
 assert.equal(x.entries().length,0);assert.equal(x.state.foods.length,0);assert.equal(x.state.hist[date+'|b'][0].t,'3 яйца жареных.');
});

const cheeseLabel={basisGrams:100,energy:930,energyUnit:'kJ',protein:5,fat:22.5,carbs:.5};
const labeledCheese={actions:[{op:'add',name:'Кремчиз',grams:40,kcal100:930,protein100:5,fat100:22.5,carbs100:.5,label:cheeseLabel}],reply:'По этикетке'};
test('a model cannot inject a local weight-row override to bypass nutritional validation',async()=>{
 const x=setup({},true);x.reply({actions:[{op:'add',name:'Банан',grams:100,kcal100:97,protein100:1,fat100:.3,carbs100:23,weightRow:{n:'Подмена',g:200,k:900,p:0,f:0,c:0}}],reply:'Приблизительная пищевая ценность'});await x.send('Банан 100 г');assert.equal(x.entries().length,1);assert.equal(x.entries()[0].n,'Банан');assert.equal(x.entries()[0].k,97);
});
test('empty mince output is retried automatically and no zero diary entry is ever saved',async()=>{
 const x=setup({},true),name='Постный говяжий фарш тушеный';x.reply((_r,_o,count)=>({actions:[{op:'add',name,grams:120,kcal100:count===1?0:180,protein100:count===1?0:20,fat100:count===1?0:9,carbs100:count===1?0:5}],reply:'Приблизительная пищевая ценность'}));await x.send(name+' 120 г');assert.equal(x.requests.length,2);assert.equal(x.entries().length,1);assert.equal(x.entries()[0].k,216);assert.ok(x.snapshots.every(s=>(s.log[date]||[]).every(e=>e.k>0)));
});
test('a legacy custom recipe with empty nutrition cannot zero a valid AI result during saveFood',async()=>{
 const name='Фарш тушеный',x=setup({foods:[{id:'old-zero',n:name,k:0,p:0,f:0,c:0,custom:true}]},true);x.reply({actions:[{op:'add',name,grams:120,kcal100:180,protein100:20,fat100:9,carbs100:5}],reply:'Оценка'});await x.send(name+' 120 г');assert.equal(x.entries()[0].k,216);assert.equal(x.state.foods[0].k,0);
});
test('the truffle cream cheese photo label produces 92 kcal for 40 g without asserting unseen carbohydrate facts',async()=>{
 const x=setup({},true),label={basisGrams:100,energy:230,energyUnit:'kcal',protein:5.8,fat:22.5};
 x.reply({actions:[{op:'add',name:'Кремчиз с трюфелем',grams:40,kcal100:930,protein100:6,fat100:65,carbs100:1.1,label}],reply:'Углеводы оценены приблизительно'});await x.send('40 гр',true);
 const entry=x.entries()[0];assert.equal(entry.k,92);assert.equal(entry.p,2);assert.equal(entry.f,9);assert.equal(entry.per100.c,1.1);assert.match(x.state.hist[date+'|b'].at(-1).t,/приблизительно/);
});
test('an inflated photo answer is retried before a converted label is saved once',async()=>{
 const x=setup({},true);x.reply((_request,_options,count)=>count===1?{...labeledCheese,actions:[{...labeledCheese.actions[0],label:undefined}]}:labeledCheese);
 await x.send('40 гр',true);assert.equal(x.requests.length,2);assert.equal(x.entries().length,1);assert.equal(x.entries()[0].g,40);assert.equal(x.entries()[0].k,89);assert.equal(x.entries()[0].f,9);assert.ok(x.state.nutrition.rows[0].k<223);
});
test('fresh photo values override cached estimates and update later text portions',async()=>{
 const x=setup({},true);x.run("Nutrition.remember(S,{n:'Кремчиз',k:300,p:5,f:25,c:10})");x.reply(labeledCheese);await x.send('40 гр',true);
 assert.equal(x.entries()[0].k,89);x.reply({...labeledCheese,actions:[{...labeledCheese.actions[0],grams:100}]});await x.send('Кремчиз 100 г');assert.equal(x.requests.length,2);assert.equal(x.entries()[1].k,222);
});
test('a label serving is not mistaken for per-100 nutrition or the eaten portion',async()=>{
 const x=setup({},true);x.reply({...labeledCheese,actions:[{...labeledCheese.actions[0],label:{basisGrams:40,energy:90,energyUnit:'kcal',protein:2,fat:9,carbs:.2}}]});
 await x.send('80 г',true);assert.equal(x.entries()[0].g,80);assert.equal(x.entries()[0].k,180);assert.equal(x.entries()[0].per100.k,225);
});
test('a new photo preserves explicitly saved manual product values',async()=>{
 const x=setup({foods:[{id:'manual-cheese',n:'Кремчиз',k:240,p:5,f:22,c:5,custom:true}]},true);x.reply(labeledCheese);await x.send('40 г',true);assert.equal(x.entries()[0].k,96);assert.equal(x.state.foods[0].k,240);
});
test('an implausible partial calorie edit leaves the existing diary and nutrition cache intact',async()=>{
 const x=setup({},true);x.reply(labeledCheese);await x.send('40 г',true);const entry=x.entries()[0];
 x.reply({actions:[{op:'edit',id:entry.id,kcal100:930}],reply:'Исправил'});await x.send('Пересчитай по фото');assert.equal(x.entries().length,1);assert.equal(x.entries()[0].k,89);assert.ok(x.state.nutrition.rows[0].k<223);
});
test('Greek yogurt goes straight to calculation with the real preparation UI installed',async()=>{
 const x=setup({},true),choice=x.preparationUI();x.reply({actions:[{op:'add',name:'Греческий йогурт',grams:50,kcal100:90,protein100:9,fat100:2,carbs100:4}],reply:'Примерная оценка'});await x.send('50 грамм греческого йогурта');assert.equal(x.requests.length,1);assert.equal(x.entries()[0].g,50);assert.equal(choice.hidden,true);assert.equal(choice.innerHTML,'');
});
test('chicken descriptions go directly to AI without changing old diary entries or preparation preferences',async()=>{
 const original={id:'saved',n:'Творог 1%',g:50,k:43,p:9,f:1,c:1,m:'b'},x=setup({log:{[date]:[original]},nutrition:{version:1,rows:[],defaults:{}}},true),choice=x.preparationUI();
 x.reply({actions:[{op:'add',name:'Куриная грудка запечённая',grams:200,kcal100:165,protein100:31,fat100:3.6,carbs100:0}],reply:'Оценка: готовый вес'});await x.send('Куриная грудка 200 г');assert.equal(x.requests.length,1);assert.equal(choice.hidden,true);assert.deepEqual(x.entries()[0],original);assert.equal(x.entries()[1].k,330);assert.deepEqual(x.state.nutrition.defaults,{});
});
test('portion percentage is passed separately from fat and a valid answer is accepted without retries',async()=>{
 const x=setup({},true);x.reply({actions:[{op:'add',name:'Творог 1%',grams:100,kcal100:90,protein100:16,fat100:1,carbs100:3}],reply:'Оценка'});await x.send('Съел 50% от 200 г творога 1%');assert.equal(x.requests.length,1);assert.equal(x.requests[0].portion,.5);assert.equal(x.entries()[0].g,100);
});
test('a volume correction reaches AI with its unit instead of silently using millilitres as grams',async()=>{
 const x=setup({},true);x.reply({actions:[{op:'add',name:'Оливковое масло',grams:100,kcal100:884,protein100:0,fat100:100,carbs100:0}],reply:'Оценка'});await x.send('Оливковое масло 100 г');const id=x.entries()[0].id;
 x.reply({actions:[{op:'edit',id,grams:45}],reply:'50 мл — примерно 45 г масла'});await x.send('50 мл');assert.equal(x.requests.length,2);assert.equal(x.requests[1].text,'50 мл');assert.equal(x.entries().length,1);assert.equal(x.entries()[0].g,45);assert.equal(x.entries()[0].k,398);
});
test('wrong AI brand mapping cannot take another dairy product manual values',async()=>{
 const original={id:'brand-a',n:'Йогурт Danone 2%',k:80,p:8,f:2,c:7,g:100,custom:true,hidden:false,aliases:['Йогурт Danone 2%'],meals:['b']},x=setup({foods:[original]},true);
 x.reply({actions:[{op:'add',foodId:'brand-a',name:'Йогурт Danone 2%',grams:100,kcal100:110,protein100:8,fat100:2,carbs100:7}],reply:'Оценка'});await x.send('Йогурт Epica 2% 100 г');assert.equal(x.entries().length,0);assert.equal(original.k,80);
 x.reply({actions:[{op:'add',name:'Йогурт Epica 2%',grams:100,kcal100:110,protein100:8,fat100:2,carbs100:7}],reply:'Оценка'});await x.send('Йогурт Epica 2% 100 г');assert.equal(x.entries().length,1);assert.equal(x.entries()[0].k,110);assert.notEqual(x.entries()[0].dishId,'brand-a');
});
test('AI parses every new portion while matching per-100 reference values are preserved',async()=>{
 const x=setup({},true);x.run("Nutrition.remember(S,{n:'Банан',k:97,p:.74,f:.29,c:23},'', 'usda')");
 x.reply(request=>({actions:[{op:'add',name:'Банан',grams:Number(request.text.match(/\d+/)[0]),kcal100:90,protein100:1,fat100:.3,carbs100:23}],reply:'Оценка'}));
 await x.send('Банан 33 г');await x.send('Банан 200 г');
 assert.equal(x.requests.length,2);assert.equal(x.entries()[0].k,32);assert.equal(x.entries()[1].k,194);
 assert.equal(x.entries()[0].per100.k,97);assert.equal(x.state.nutrition.rows[0].k,97);
});
test('new AI results populate the private database and later descriptions still use AI',async()=>{
 const x=setup({},true);x.reply({actions:[{op:'add',name:'Сюзьма 5%',grams:200,kcal100:111,protein100:10.7,fat100:5,carbs100:5.8}],reply:'Примерная оценка'});
 await x.send('Сюзьма 5% 200 г');assert.equal(x.requests.length,1);
 assert.equal(x.state.nutrition.rows[0].p,10.7);
 x.reply({actions:[{op:'add',name:'Сюзьма 5%',grams:50,kcal100:111,protein100:10.7,fat100:5,carbs100:5.8}],reply:'Примерная оценка'});await x.send('Сюзьма 5% 50 г');assert.equal(x.requests.length,2);assert.equal(x.entries()[1].k,56);
});
test('a fresh AI estimate replaces an older estimated cache instead of being silently overridden',async()=>{
 const x=setup({},true);x.run("Nutrition.remember(S,{n:'Картошка тушеная',k:150,p:2,f:6,c:20},'','estimate')");x.reply({actions:[{op:'add',name:'Картошка тушеная',grams:120,kcal100:100,protein100:2,fat100:3,carbs100:16}],reply:'Приблизительная оценка'});await x.send('Картошка тушеная 120 грамм');assert.equal(x.requests.length,1);assert.equal(x.entries()[0].k,120);assert.equal(x.state.nutrition.rows[0].k,100);
});
test('explicit per-100 correction updates future portions while changing only weight leaves the base unchanged',async()=>{
 const x=setup({},true);x.reply({actions:[{op:'add',name:'Сюзьма 5%',grams:200,kcal100:111,protein100:10.7,fat100:5,carbs100:5.8}],reply:'Оценка'});
 await x.send('Сюзьма 5% 200 г');const id=x.entries()[0].id;
 x.reply({actions:[{op:'edit',id,kcal100:123,protein100:12,fat100:5,carbs100:6}],reply:'Исправлено'});
 await x.send('Исправь: на 100 г 123 ккал, белки 12, жиры 5, углеводы 6');
 assert.equal(x.state.nutrition.rows.find(r=>r.n==='Сюзьма 5%').origin,'manual');
 await x.send('50 г');assert.equal(x.entries()[0].per100.k,123);
 x.reply({actions:[{op:'add',name:'Сюзьма 5%',grams:100,kcal100:111,protein100:10.7,fat100:5,carbs100:5.8}],reply:'Оценка'});await x.send('Сюзьма 5% 100 г');assert.equal(x.entries().at(-1).k,123);assert.equal(x.requests.length,3);
});
async function until(predicate){for(let i=0;i<40&&!predicate();i++)await Promise.resolve();assert.ok(predicate(),'expected asynchronous task state')}

test('independent meals calculate concurrently, retain separate context and save out-of-order answers to their own messages',async()=>{
 const x=setup(),pending=new Map();
 x.reply(request=>new Promise(resolve=>pending.set(request.text,resolve)));
 const first=x.send('Вафли 50 г',true);await until(()=>x.requests.length===1);
 const second=x.send('Банан 100 г');await until(()=>x.requests.length===2);
 const third=x.send('Рис 200 г');await until(()=>x.run('foodJobs.size')===3);
 assert.equal(x.requests.length,2);assert.ok(x.progress.some(markup=>markup.includes('В очереди')));
 assert.deepEqual(x.requests.map(request=>request.history),[[],[]]);assert.equal(x.requests[1].mode,'dish');
 assert.notEqual(x.requests[0].requestId,x.requests[1].requestId);
 const make=(name,grams)=>({reply:'Добавлено',actions:[{...estimate.actions[0],name,grams}]});
 pending.get('Банан 100 г')(make('Банан',100));await second;await until(()=>x.requests.length===3);
 pending.get('Рис 200 г')(make('Рис',200));await third;
 pending.get('Вафли 50 г')(make('Вафли',50));await first;
 assert.deepEqual(x.entries().map(entry=>entry.n),['Банан','Рис','Вафли']);
 for(const request of x.requests){
  const history=x.state.hist[date+'|b'],source=history.find(message=>message.task===request.requestId&&message.r==='me'),notice=history.find(message=>message.task===request.requestId&&message.r==='ai');
  assert.ok(source&&notice);assert.equal(source.thread,notice.thread);assert.equal(notice.ids.length,1);
 }
 assert.deepEqual(x.requests[2].history,[]);assert.doesNotMatch(x.requests[2].context,/Вафли, 50 г|Банан, 100 г/);
});

test('an unrelated new dish after a photo receives neither the photo nor the previous entry ID',async()=>{
 const x=setup();await x.send('Вафли 50 г',true);const old=x.entries()[0];
 x.reply({reply:'Добавлено',actions:[{...estimate.actions[0],name:'Рис',grams:200}]});await x.send('Рис 200 г');
 const next=x.requests[1];assert.deepEqual(next.history,[]);assert.equal(pictures(foodRequest(next)).length,0);assert.ok(!next.context.includes(old.id));assert.equal(x.entries().length,2);
});

test('an explicit clarification targets an older dish without including the newer dish or its photo',async()=>{
 const x=setup();await x.send('Вафли 50 г',true);const first=x.entries()[0],thread=x.state.hist[date+'|b'][0].thread;
 x.reply({reply:'Добавлено',actions:[{...estimate.actions[0],name:'Рис',grams:200}]});await x.send('Рис 200 г');const second=x.entries()[1];
 x.run(`replyFood('${thread}')`);
 x.reply({reply:'Исправлено',actions:[{op:'edit',id:first.id,grams:75}]});await x.send('исправь вес на 75 г');
 const request=x.requests.at(-1);assert.ok(request.context.includes(first.id));assert.ok(!request.context.includes(second.id));assert.equal(request.history.filter(message=>message.image).length,0);assert.ok(request.history.every(message=>!message.text.includes('Рис')));
 assert.equal(x.entries().length,2);assert.equal(first.g,75);assert.equal(second.g,200);
});

test('a clarification waits for its pending parent and sees the saved entry before it edits',async()=>{
 const x=setup();let complete;
 x.reply(()=>new Promise(resolve=>complete=resolve));const first=x.send('Вафли 50 г',true);await until(()=>x.requests.length===1);
 const next=x.send('исправь вес на 75 г');await until(()=>x.run('foodJobs.size')===2);assert.equal(x.requests.length,1);
 x.reply(()=>({reply:'Исправлено',actions:[{op:'edit',id:x.entries()[0].id,grams:75}]}));complete(estimate);
 await first;await next;assert.equal(x.requests.length,2);assert.equal(x.entries().length,1);assert.equal(x.entries()[0].g,75);assert.ok(x.requests[1].history.some(message=>message.role==='model'&&message.text.includes(x.entries()[0].id)));
});

test('a new task cannot edit an unrelated diary entry even if a malformed model reply tries to target it',async()=>{
 const x=setup();await x.send('Вафли 50 г',true);const original={...x.entries()[0]};
 x.reply({reply:'Исправлено',actions:[{op:'edit',id:original.id,grams:999}]});await x.send('Рис 200 г');
 assert.equal(x.entries().length,1);assert.deepEqual({...x.entries()[0]},original);assert.match(x.state.hist[date+'|b'].at(-1).lbl,/^request-/);
});

test('resuming after reload pairs each failed request with its own source instead of the nearest later user message',async()=>{
 const x=setup();x.reply(()=>{throw Object.assign(Error('unavailable'),{kind:'unavailable',retryable:true})});
 await x.send('Вафли 50 г',true);await x.send('Рис 200 г');
 vm.runInContext(fs.readFileSync(new URL('../diary-backup.js',import.meta.url),'utf8'),x.context);
 const state=x.run('DiaryBackup.parse(DiaryBackup.stringify(S))'),y=setup(JSON.parse(JSON.stringify(state)));y.run('loadHist()');
 const notices=y.state.hist[date+'|b'].filter(message=>message.r==='ai');
 y.reply(request=>({reply:'Добавлено',actions:[{...estimate.actions[0],name:request.text.startsWith('Рис')?'Рис':'Вафли',grams:request.text.startsWith('Рис')?200:50}]}));
 await y.run(`retryFood('${notices[1].lbl}')`);await y.run(`retryFood('${notices[0].lbl}')`);
 assert.deepEqual(y.requests.map(request=>request.text),['Рис 200 г','Вафли 50 г']);assert.equal(y.requests[1].image,thumbnail);assert.equal(y.requests[0].image,undefined);assert.equal(y.entries().length,2);
});

test('a successful clarification retires the failed parent retry so it cannot later add the meal twice',async()=>{
 const x=setup();x.reply(()=>{throw Object.assign(Error('unavailable'),{kind:'unavailable',retryable:true})});await x.send('Вафли 50 г',true);
 const parent=x.state.hist[date+'|b'][1],id=parent.lbl;x.reply(estimate);await x.send('попробуй ещё раз');
 assert.equal(x.entries().length,1);assert.equal(x.run(`foodJobs.has('${id}')`),false);assert.equal(parent.lbl,'Уточнено');
 const count=x.requests.length;await x.run(`retryFood('${id}')`);assert.equal(x.requests.length,count);assert.equal(x.entries().length,1);
});

test('rolling back one failed batch preserves an independent meal that finished while it was waiting',async()=>{
 const x=setup();let finish;
 x.reply(request=>request.text==='Две порции'?new Promise(resolve=>finish=resolve):{reply:'Добавлено',actions:[{...estimate.actions[0],name:'Банан',grams:100}]});
 const pending=x.send('Две порции');await until(()=>x.requests.length===1);await x.send('Банан 100 г');
 const saved={...x.entries()[0]},saveFood=x.context.saveFood;
 x.context.saveFood=(...args)=>{if(args[0]==='Ошибка порции')throw Error('fixture');return saveFood(...args)};
 finish({reply:'Добавлено',actions:[{...estimate.actions[0],name:'Первая порция'},{...estimate.actions[0],name:'Ошибка порции'}]});await pending;
 assert.equal(x.entries().length,1);assert.deepEqual({...x.entries()[0]},saved);
 const notices=x.state.hist[date+'|b'].filter(message=>message.r==='ai');assert.match(notices[0].t,/запись не сохранилась/);assert.deepEqual([...notices[1].ids],[saved.id]);
});

test('a completed background calculation does not interrupt a new voice recording',async()=>{
 const x=setup();let finish;
 x.reply(()=>new Promise(resolve=>finish=resolve));const pending=x.send('Вафли 50 г');await until(()=>x.requests.length===1);
 x.run('VOICE={phase:"recording"}');x.context.render=()=>{throw Error('render would cancel the microphone')};
 finish(estimate);await pending;assert.equal(x.entries().length,1);assert.equal(x.run('VOICE.phase'),'recording');
});

test('a background food response does not replace an open coach conversation or its draft',async()=>{
 const x=setup();x.context.V='coach';x.context.render=()=>{throw Error('coach DOM must remain intact')};
 await x.send('Вафли 50 г');assert.equal(x.entries().length,1);
 assert.equal(x.state.hist[date+'|b'].at(-1).ids.length,1);
});

test('AI identities count ten differently worded diary entries as one frequent dish across meals',async()=>{
 const x=setup(),names=['Овсянка на молоке','Молочная овсяная каша','Овсяная каша, молочная'];
 for(let i=0;i<10;i++){
  x.run(`meal='${i<5?'b':'l'}'`);
  x.reply(()=>({reply:'КБЖУ оценены',actions:[{op:'add',name:names[i%3],grams:200,kcal100:110,protein100:4,fat100:3,carbs100:16,...(x.state.foods[0]?{foodId:x.state.foods[0].id}:{})}]}));
  await x.send(names[i%3]+' 200 г');
 }
 assert.equal(x.state.foods.filter(dish=>!dish.hidden).length,1);
 assert.equal(new Set(x.entries().map(entry=>entry.dishId)).size,1);
 assert.equal(x.run('DishCatalog.frequent(S,"b")[0].count'),10);
 assert.equal(x.run('DishCatalog.frequent(S,"l")[0].count'),10);
 assert.ok(x.requests.slice(1).some(request=>request.knownDishes.some(dish=>dish.id===x.state.foods[0].id)));
});

test('exact saved recipe names honor manual nutrition and an unknown model ID cannot target another dish',async()=>{
 const x=setup({foods:[{id:'manual',n:'Моя каша',d:'',g:200,k:123,p:5,f:3,c:19,aliases:[],meals:['b'],custom:true,pinned:true}]});
 x.reply({reply:'Добавлено',actions:[{op:'add',name:'Моя каша',grams:200,kcal100:300,protein100:20,fat100:10,carbs100:35,foodId:'unknown'}]});
 await x.send('Моя каша 200 г');
 assert.equal(x.entries()[0].k,246);assert.equal(x.entries()[0].dishId,'manual');
 assert.equal(x.state.foods[0].k,123);
});

test('photo plus 50 grams sends the original image and saves calories and macros for exactly that portion',async()=>{
  const x=setup();
  // An upstream default portion must not override the explicit single-food weight.
  x.reply({...estimate,actions:[{...estimate.actions[0],grams:100}]});
  await x.send('50 гр вафли',true);
  assert.equal(x.requests.length,1);assert.equal(x.requests[0].mode,'photo');assert.equal(x.requests[0].image,fullImage);
  assert.equal(x.entries().length,1);
  const {g,k,p,f,c,m}=x.entries()[0];assert.deepEqual({g,k,p,f,c,m},{g:50,k:230,p:3,f:11,c:30,m:'b'});
  const body=foodRequest(x.requests[0]);assert.equal(pictures(body)[0].data,fullImage);assert.match(body.systemInstruction.parts[0].text,/не проси калории, КБЖУ/);assert.match(body.systemInstruction.parts[0].text,/Примерная оценка по фото/);
});

test('temporary failure keeps the same photo and meal, shows continued processing and writes exactly once',async()=>{
 const x=setup();x.reply((_request,_options,attempt)=>{
  assert.equal(x.entries().length,0);
  if(attempt<3)throw Object.assign(new Error('unavailable'),{kind:'unavailable',retryable:true});
  return estimate;
 });
 await x.send('50 гр вафли',true);
 assert.equal(x.requests.length,3);assert.deepEqual(x.requests[0],x.requests[1]);assert.deepEqual(x.requests[1],x.requests[2]);
 assert.equal(x.entries().length,1);assert.equal(x.entries()[0].k,230);assert.ok(x.progress.some(markup=>markup.includes('Продолжаю считать…')));
 assert.equal(x.state.hist[date+'|b'].filter(message=>message.r==='me').length,1);
 for(const snapshot of x.snapshots){if(snapshot.log[date]?.length)assert.ok(snapshot.hist[date+'|b'].some(message=>message.ids?.includes(snapshot.log[date][0].id)))}
});

test('two biscuits survive an incomplete primary-model response and reach the diary through one client request',async()=>{
 const x=setup(),original=globalThis.fetch;
 const complete={reply:'КБЖУ оценены',actions:[{op:'add',name:'Печенье с джемом',grams:40,kcal100:380,protein100:5,fat100:11,carbs100:65}]};
 let upstreamCalls=0;
 globalThis.fetch=async()=>{
  const result=++upstreamCalls===1?{reply:'Записал два печенья.',actions:[{op:'add'}]}:complete;
  return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(result)}]}}]});
 };
 x.reply(async request=>{
  const response=await worker.fetch(new Request('https://fixture.test',{method:'POST',headers:{Origin:'https://kolpakov-uz.github.io'},body:JSON.stringify(telegramPayload(request))}),{...telegramEnvFixture,MODEL:'gemini-4-hydrogen',MODEL_FALLBACKS:'gemini-3.8-flash,gemini-3.5-flash-lite'});
  assert.equal(response.status,200);
  return JSON.parse((await response.json()).text);
 });
 try{
  await x.send('Две печеньки с вишнёвым джемом');
  assert.equal(upstreamCalls,2);
  assert.equal(x.requests.length,1);
  assert.equal(x.entries().length,1);
  assert.equal(x.entries()[0].g,40);
  assert.equal(x.entries()[0].k,152);
  assert.equal(x.state.hist[date+'|b'].filter(message=>message.r==='me').length,1);
 }finally{globalThis.fetch=original}
});

test('an invalid or partial batch is retried before any item is written and allows a larger complete reply',async()=>{
 const x=setup();x.reply((_request,_options,attempt)=>{
  assert.equal(x.entries().length,0);
  if(attempt===1)return '{"actions":[';
  if(attempt===2)return {actions:[estimate.actions[0],{op:'add',name:'Неполный продукт',grams:50}]};
  return estimate;
 });
 await x.send('50 г вафли',true);
 assert.equal(x.requests.length,3);assert.equal(x.requests[1].outputTokens,3200);assert.equal(x.requests[2].outputTokens,6400);assert.equal(x.entries().length,1);
});

test('a persistent outage retains a resumable request and double-tapping continue cannot duplicate it',async()=>{
 const x=setup();x.reply(()=>{throw Object.assign(new Error('unavailable'),{kind:'unavailable',retryable:true})});await x.send('50 г вафли',true);
 const notice=x.state.hist[date+'|b'].at(-1);assert.match(notice.lbl,/^request-/);assert.equal(x.requests.length,3);assert.equal(x.entries().length,0);assert.ok(x.progress.at(-1).includes('Продолжить расчёт'));
 let complete;x.reply(()=>new Promise(resolve=>complete=resolve));
 const pending=x.run(`retryFood('${notice.lbl}')`);await x.run(`retryFood('${notice.lbl}')`);
 assert.equal(x.requests.length,4);complete(estimate);await pending;
 assert.equal(x.entries().length,1);assert.equal(x.requests[3].image,fullImage);assert.equal(x.state.hist[date+'|b'].filter(message=>message.r==='me').length,1);
});

test('saved request can resume after backup and reload with the same photo caption and original day',async()=>{
 const x=setup();x.reply(()=>{throw Object.assign(new Error('unavailable'),{kind:'unavailable',retryable:true})});await x.send('50 г вафли',true);
 vm.runInContext(fs.readFileSync(new URL('../diary-backup.js',import.meta.url),'utf8'),x.context);
 const restored=x.run('DiaryBackup.parse(DiaryBackup.stringify(S))');const y=setup(JSON.parse(JSON.stringify(restored)));
 y.run('loadHist()');const notice=y.state.hist[date+'|b'].at(-1);await y.run(`retryFood('${notice.lbl}')`);
 assert.equal(y.entries().length,1);assert.equal(y.requests[0].text,'50 г вафли');assert.equal(y.requests[0].image,thumbnail);assert.match(y.requests[0].context,/2026-11-11/);
});

test('daily quota pauses immediately with a clear message and keeps the request available',async()=>{
 const x=setup();x.reply(()=>{throw Object.assign(new Error('quota'),{kind:'quota',status:429,retryable:false})});await x.send('50 г вафли',true);
 assert.equal(x.requests.length,1);assert.equal(x.entries().length,0);assert.match(x.state.hist[date+'|b'].at(-1).t,/Лимит ИИ на сегодня исчерпан/);assert.ok(x.progress.at(-1).includes('Продолжить расчёт'));
});

test('an interrupted local batch rolls back completely before a manual retry',async()=>{
 const x=setup();let writes=0;x.context.saveFood=()=>{if(++writes===2)throw Error('fixture failure')};
 x.reply({actions:[estimate.actions[0],{...estimate.actions[0],name:'Другая порция'}]});await x.send('Две вафли',true);
 assert.equal(x.requests.length,1);assert.equal(x.entries().length,0);const notice=x.state.hist[date+'|b'].at(-1);assert.match(notice.t,/запись не сохранилась/);
 await x.run(`retryFood('${notice.lbl}')`);assert.equal(x.entries().length,2);assert.equal(x.requests.length,2);
});

test('an imported invalid retry label is never turned into executable markup',()=>{
 const x=setup({hist:{[date+'|b']:[{r:'me',t:'50 г вафли'},{r:'ai',lbl:'request-x-\'onclick=bad',t:'Запрос сохранён'}]}});
 x.run('loadHist()');assert.equal(x.run('foodJobs.size'),0);
});

test('a generic failure written by the model is retried while a useful clarification is shown',async()=>{
 const x=setup();x.reply((_request,_options,attempt)=>attempt===1?{actions:[],reply:'Не удалось посчитать. Попробуйте позже.'}:estimate);await x.send('50 г вафли',true);
 assert.equal(x.requests.length,2);assert.equal(x.entries().length,1);
 const y=setup();y.reply({actions:[],reply:'Какое блюдо на фото?'});await y.send('50 г',true);assert.equal(y.requests.length,1);assert.equal(y.entries().length,0);assert.equal(y.state.hist[date+'|b'].at(-1).t,'Какое блюдо на фото?');
});

test('retry after a failed recognition retains the full photo and original weight and produces the first entry',async()=>{
  const x=setup();x.reply({actions:[],reply:'Уточните КБЖУ вафли на 100 грамм'});
  await x.send('50 гр вафли',true);assert.equal(x.entries().length,0);
  x.reply(estimate);await x.send('попробуй ещё раз');
  const retry=x.requests[1];assert.equal(retry.mode,'dish');assert.equal(retry.history[0].image,fullImage);assert.equal(retry.history[0].text,'50 гр вафли');assert.equal(x.entries().length,1);
  const body=foodRequest(retry);assert.equal(pictures(body)[0].data,fullImage);assert.equal(body.contents.at(-1).parts.at(-1).text.split('ТЕКУЩЕЕ СООБЩЕНИЕ: ')[1],'попробуй ещё раз');
});

test('a saved photo from the existing diary works after reload and a bare weight cannot edit an unrelated old entry',async()=>{
  const old={id:'other',m:'b',n:'Творог',g:200,k:200,p:30,f:5,c:5};
  const x=setup({log:{[date]:[old]},hist:{[date+'|b']:[{r:'me',t:'Вафля',img:'data:image/jpeg;base64,'+thumbnail},{r:'ai',t:'Не удалось посчитать'}]}});
  await x.send('50 г');assert.equal(x.requests.length,1);assert.equal(x.requests[0].history[0].image,thumbnail);assert.equal(old.g,200);assert.equal(x.entries().at(-1).g,50);
});

test('a re-estimate receives the stored entry ID and an edit changes that entry without adding a duplicate',async()=>{
  const x=setup();await x.send('50 г вафли',true);const id=x.entries()[0].id;
  x.reply({actions:[{op:'edit',id,grams:50,kcal100:440,protein100:6,fat100:20,carbs100:60}],reply:'Уточнил оценку по фото'});
  await x.send('пересчитай по фото');
  assert.match(x.requests[1].history.find(message=>message.role==='model').text,new RegExp(id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.equal(x.entries().length,1);assert.equal(x.entries()[0].id,id);assert.equal(x.entries()[0].k,220);
});
test('changing only weight after a successful photo is local, preserves its image and never adds a second portion',async()=>{
 const x=setup();await x.send('Обед',true);const entry=x.entries()[0],id=entry.id;
 await x.send('425 г');assert.equal(x.requests.length,1);assert.equal(x.entries().length,1);assert.equal(x.entries()[0].id,id);assert.equal(x.entries()[0].g,425);assert.equal(x.state.hist[date+'|b'][0].img,'data:image/jpeg;base64,'+thumbnail);
});
test('a total weight for a multi-product photo never changes only the last component locally',async()=>{
 const x=setup();x.reply({actions:[{...estimate.actions[0],name:'Вафли',grams:30},{...estimate.actions[0],name:'Ягоды',grams:20}],reply:'Оценка по фото'});await x.send('Десерт',true);const [a,b]=x.entries();
 x.reply({actions:[{op:'edit',id:a.id,grams:60},{op:'edit',id:b.id,grams:40}],reply:'Общий вес 100 г'});await x.send('100 г');assert.equal(x.requests.length,2);assert.equal(x.requests[1].history.some(m=>m.image),false);assert.equal(x.entries().reduce((sum,e)=>sum+e.g,0),100);
});
test('a composition correction reuses saved records as text; explicit photo re-estimation sends the image again',async()=>{
 const x=setup();await x.send('Обед',true);const entry=x.entries()[0],thread=x.state.hist[date+'|b'][0].thread;
 x.reply({actions:[{op:'edit',id:entry.id,kcal100:430,protein100:6,fat100:19,carbs100:59}],reply:'Уточнён состав'});
 x.run(`replyFood('${thread}')`);await x.send('Убери сыр из состава');assert.equal(x.requests.length,2);assert.equal(x.requests[1].history.some(m=>m.image),false);assert.ok(x.requests[1].history.some(m=>m.text.includes(entry.id)));
 await x.send('Пересчитай по фото');assert.equal(x.requests.length,3);assert.equal(x.requests[2].history.filter(m=>m.image).length,1);assert.equal(x.entries().length,1);
});

test('multiple foods split the total weight and a fraction is not replaced with the full weight',async()=>{
  const x=setup();x.reply({actions:[{...estimate.actions[0],name:'Вафли',grams:30},{...estimate.actions[0],name:'Ягоды',grams:20}]});
  await x.send('50 г десерта',true);assert.equal(x.entries().reduce((sum,entry)=>sum+entry.g,0),50);
  const y=setup();y.reply({...estimate,actions:[{...estimate.actions[0],grams:25}]});await y.send('съел половину вафли 50 г',true);assert.equal(y.entries()[0].g,25);assert.equal(y.requests[0].portion,.5);
  const z=setup();z.reply({...estimate,actions:[{...estimate.actions[0],name:'Вафли с ягодами',grams:70}]});await z.send('50 г вафли и 20 г ягод',true);assert.equal(z.entries()[0].g,70);
  const perItem=setup();perItem.reply({...estimate,actions:[{...estimate.actions[0],grams:100}]});await perItem.send('Две вафли по 50 г',true);assert.equal(perItem.entries()[0].g,100);
  const volume=setup();volume.reply({...estimate,actions:[{...estimate.actions[0],name:'Масло',grams:45}]});await volume.send('50 мл масла',true);assert.equal(volume.entries()[0].g,45);
});

test('new photos replace the old image, history stays within its meal and normal cached text entries still work',async()=>{
  const x=setup({hist:{[date+'|d']:[{r:'me',t:'Другой приём пищи',img:'data:image/jpeg;base64,'+thumbnail}]},dc:{банан:{n:'Банан',g:100,k:89,p:1,f:0,c:23}}});
  x.reply({actions:[{op:'add',name:'Банан',grams:100,kcal100:89,protein100:1,fat100:0,carbs100:23}],reply:'Оценка'});await x.send('100 г банан');assert.equal(x.requests.length,1);assert.equal(x.entries()[0].k,89);x.reply(estimate);
  await x.send('50 г вафли',true);await x.send('Новая вафля 100 г',true);
  const request=x.requests.at(-1);assert.ok(request.history.every(message=>!message.image));assert.equal(pictures(foodRequest(request)).length,1);
  x.run("meal='d'");assert.equal(x.run("foodHistory('2026-11-10','b',false).length"),0);
});

test('legacy total-portion items still scale correctly when the user supplies a photo weight',()=>{
  const x=setup();x.context.legacy={items:[{name:'Вафля',grams:100,kcal:460,protein:6,fat:22,carbs:60}]};
  x.run(`applyDish(legacy,'${date}','b','50 г','',50)`);assert.equal(x.entries()[0].k,230);assert.equal(x.entries()[0].g,50);
});

test('food requests retain just one recent image and no longer duplicate the current message in history',async()=>{
  const x=setup();await x.send('50 г вафли',true);assert.deepEqual(x.requests[0].history,[]);
  const body=foodRequest({mode:'dish',text:'посчитай сам',history:[{role:'user',text:'первое фото',image:thumbnail},{role:'model',text:'вопрос'},{role:'user',text:'последнее фото',image:fullImage}]});
  assert.equal(pictures(body).length,1);assert.equal(pictures(body)[0].data,fullImage);
  const png=foodRequest({mode:'dish',text:'50 г',history:[{role:'user',image:thumbnail,mimeType:'image/png'}]});assert.equal(pictures(png)[0].mimeType,'image/png');
  assert.equal(pictures(foodRequest({mode:'dish',text:'100 г риса'})).length,0);
});

test('invalid photo data is rejected before contacting Gemini',async()=>{
  const original=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;throw Error('unexpected upstream')};
  try{
    for(const image of ['',42,'not base64 <img>','a'.repeat(1600001)]){
      const request=new Request('https://fixture.test',{method:'POST',headers:{Origin:'https://kolpakov-uz.github.io'},body:JSON.stringify(telegramPayload({mode:'photo',text:'50 г',image}))});
      const response=await worker.fetch(request,telegramEnvFixture);assert.ok([400,413].includes(response.status));
    }
    assert.equal(calls,0);
  }finally{globalThis.fetch=original}
});

test('an authenticated photo follow-up reaches the configured Gemini model with image, caption and estimation rules',async()=>{
  const original=globalThis.fetch;let sent,target;
  globalThis.fetch=async(url,options)=>{target=url;sent=JSON.parse(options.body);return Response.json({candidates:[{content:{parts:[{text:JSON.stringify(estimate)}]}}]})};
  try{
    const request=new Request('https://fixture.test',{method:'POST',headers:{Origin:'https://kolpakov-uz.github.io'},body:JSON.stringify(telegramPayload({mode:'dish',text:'попробуй ещё раз',history:[{role:'user',text:'50 гр вафли',image:fullImage}]}))});
    const response=await worker.fetch(request,{...telegramEnvFixture,MODEL:'gemini-3.5-flash-lite',GEMINI_KEY:'fixture-only'});
    assert.equal(response.status,200);assert.match(target,/gemini-3\.5-flash-lite:generateContent$/);assert.equal(pictures(sent)[0].data,fullImage);assert.equal(sent.contents[0].parts[1].text,'50 гр вафли');assert.deepEqual(JSON.parse((await response.json()).text),estimate);
  }finally{globalThis.fetch=original}
});
