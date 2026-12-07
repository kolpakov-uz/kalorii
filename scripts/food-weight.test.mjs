import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const load=()=>{const c=vm.createContext({});for(const f of ['nutrition.js','food-weight-seed.js','food-weight.js','diary-backup.js'])vm.runInContext(fs.readFileSync(new URL('../'+f,import.meta.url),'utf8'),c);return vm.runInContext('({FoodWeight,FoodWeightSeed,Nutrition,DiaryBackup})',c)};
const samples={rice:'рис',pasta:'макароны из твердых сортов пшеницы',buckwheat:'гречка',oats:'овсяные хлопья',millet:'пшено',bulgur:'булгур',couscous:'кускус',barley:'перловая крупа',lentils:'чечевица',chickpeas:'нут',kidney:'фасоль красная',peas:'горох колотый',chicken:'куриное филе'};
function entry(F,s,text,id){const p=F.prepare(s,text);assert.ok(p.row,text);const e={id,g:150,...p.row,weightBasis:p.context};F.confirm(s,e);return e}
for(const [group,name] of Object.entries(samples)){
 test(`${group}: first choice, 4/5 boundary, sixth automatic and explicit reset`,()=>{
  const {FoodWeight:F}=load(),s={nutrition:{version:1,rows:[],defaults:{[group]:'raw'}}},text=name+' 150 г';
  assert.equal(F.prepare(s,text).choice.group,group);assert.equal(F.count(s,group),0);
  for(let i=1;i<=5;i++){
   assert.ok(F.prepare(s,text).choice,`still asks before confirmation ${i}`);
   entry(F,s,F.choose(text,'raw'),'entry'+i);assert.equal(F.count(s,group),i);
  }
  const automatic=F.prepare(s,text);assert.equal(automatic.context.source,'habit');assert.equal(automatic.context.basis,'raw');
  F.confirm(s,{id:'automatic',weightBasis:automatic.context});assert.equal(F.count(s,group),5);
  const cooked=F.choose(text,group==='chicken'?'baked':'boiled');entry(F,s,cooked,'opposite');
  assert.equal(F.count(s,group),1);assert.equal(F.habit(s,group).basis,'cooked');assert.ok(F.prepare(s,text).choice);
 });
 test(`${group}: verified matching states recalculate the same record`,()=>{
  const {FoodWeight:F,FoodWeightSeed:seed}=load(),s={},e=entry(F,s,F.choose(name+' 150 г','raw'),'one');e.g=150;e.m='l';e.dishId='old';
  const cookedMethod=group==='chicken'?'baked':'boiled',source=seed.find(r=>r.group===group&&r.method===cookedMethod);
  assert.ok(F.change(s,e,cookedMethod));assert.equal(e.id,'one');assert.equal(e.g,150);assert.equal(e.m,'l');assert.equal(e.k,Math.round(source.k*1.5));assert.equal(e.per100.k,source.k);assert.equal(e.weightBasis.basis,'cooked');assert.equal(e.dishId,undefined);
  F.confirm(s,e);assert.equal(F.count(s,group),1,'same entry is not new evidence');
 });
}
test('rice/pasta and all other families have independent streaks',()=>{
 const {FoodWeight:F}=load(),s={};for(const [g,n] of Object.entries(samples)){entry(F,s,F.choose(n+' 150 г','raw'),g);assert.equal(F.count(s,g),1)}
 entry(F,s,F.choose('рис 150 г','boiled'),'rice2');assert.equal(F.habit(s,'pasta').basis,'raw');assert.equal(F.habit(s,'rice').basis,'cooked');
});
test('negations and conflicting states never supply a guessed opposite',()=>{
 const {FoodWeight:F}=load(),s={};for(let i=0;i<5;i++)entry(F,s,'рис сухой 100 г','r'+i);
 for(const text of ['рис не сухой 100 г','рис несухой 100 г','рис не до варки 100 г','рис не после варки 100 г','рис сырой и готовый 100 г']){
  // "и" is a multi-product/ambiguous sentence and is deliberately outside the single-product parser.
  const p=F.prepare(s,text);assert.ok(!p.row,text);
 }
 assert.equal(F.prepare(s,'рис не сухой а варёный 100 г').context.basis,'cooked');
 assert.equal(F.prepare(s,'куриное филе в сыром виде 100 г').context.basis,'raw');
 assert.ok(F.prepare(s,'рис сухой варёный 100 г').choice);
 assert.ok(F.prepare(s,F.choose('рис не сухой 100 г','boiled')).row,'a real choice overrides negated text');
 assert.ok(!F.prepare(s,'рис не после варки варёный 100 г').row);
 assert.ok(F.prepare(s,'рис готовый не варёный 100 г').blocked);
 assert.ok(F.prepare(s,'рис сырой и готовый 100 г').blocked);
 assert.ok(F.prepare(s,'рис 100 г и куриное филе 200 г').blocked);
});
test('whole grain, brown rice and cooking methods stay distinct',()=>{
 const {FoodWeight:F}=load();
 assert.equal(F.prepare({},'цельнозерновые макароны варёные 100 г').row.k,149);
 assert.equal(F.prepare({},'рис бурый варёный 100 г').row.k,123);
 assert.equal(F.prepare({},'куриное филе тушёное 100 г').row.k,151);
 assert.equal(F.prepare({},'куриное филе запечённое 100 г').row.k,165);
 assert.equal(F.prepare({},'куриное филе готовое 100 г').choice.stage,'method');
 for(const t of ['куриное филе варёное 100 г','куриное филе жареное 100 г','рис басмати 100 г','макароны Barilla 100 г','гречневые макароны 100 г','рис белый бурый 100 г','белая фасоль 100 г','горох зелёный 100 г','картофель в мундире 100 г'])assert.ok(F.prepare({},t).blocked,t);
});
test('ready meals, dairy and similar words are not weight-basis questions',()=>{
 const {FoodWeight:F}=load();for(const t of ['греческий йогурт 50 г','творог 5% 200 г','рисовые хлебцы 50 г','овсяное печенье 50 г','гречневый суп 250 г','куриные котлеты 100 г','паста болоньезе 300 г','рисовый пудинг 100 г','салат из куриного филе 100 г'])assert.equal(F.prepare({},t).handled,false,t);
});
test('potato has no verified same-variety pair: no habit, while existing explicitly raw lookup is preserved',()=>{
 const {FoodWeight:F}=load();assert.ok(F.prepare({},'картофель 150 г').blocked);assert.ok(F.prepare({},'картофель варёный 150 г').blocked);assert.equal(F.prepare({},'картофель сырой без кожуры 150 г').handled,false);
});
test('manual per-100 values retain priority for the matching state',()=>{
 const {FoodWeight:F,Nutrition:N}=load(),s={};const row=F.prepare(s,'рис варёный 100 г').row;
 N.remember(s,{n:row.n,k:140,p:3,f:1,c:30},'','manual');assert.equal(F.prepare(s,'рис варёный 100 г').row.k,140);assert.equal(F.prepare(s,'рис сухой 100 г').row.k,365);
});
test('every seed row has source identity, all four real nutrient values and a safe pair',()=>{
 const {FoodWeightSeed:seed,Nutrition:N}=load();assert.equal(seed.length,31);
 for(const r of seed){assert.ok(N.plausible(r),r.n);assert.ok(Number.isInteger(r.fdcId));assert.ok(r.description);assert.ok(seed.some(p=>p.group===r.group&&p.variant===r.variant&&p.basis!==r.basis));}
});
test('missing reference file fails safely before any choice or inferred calculation',()=>{
 const c=vm.createContext({});for(const file of ['nutrition.js','food-weight.js'])vm.runInContext(fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),c);
 assert.match(c.FoodWeight.prepare({},'рис 150 г').blocked,/не загрузился/);assert.match(c.FoodWeight.prepare({},'рис варёный 150 г').blocked,/не загрузился/);
});
test('backup roundtrip preserves entry basis and streak; old backups do not learn old defaults',()=>{
 const {FoodWeight:F,DiaryBackup:B}=load(),s={log:{'2026-12-01':[]}};
 const e=entry(F,s,'рис сухой 150 г','r1');s.log['2026-12-01'].push({id:e.id,n:e.n,g:150,m:'l',k:548,p:11,f:1,c:120,weightBasis:e.weightBasis});
 const copy=B.parse(B.stringify(s));assert.equal(copy.nutrition.weightHabits.rice.confirmations[0],'r1');assert.equal(copy.log['2026-12-01'][0].weightBasis.basis,'raw');
 const old=B.parse(B.stringify({nutrition:{version:1,rows:[],defaults:{rice:'boiled'}}}));assert.ok(F.prepare(old,'рис 150 г').choice);
 s.nutrition.weightHabits.rice.confirmations=['same','same'];assert.throws(()=>B.parse(B.stringify(s)));
});
