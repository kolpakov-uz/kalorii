import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL('../'+file,import.meta.url),'utf8'),context=vm.createContext({});
vm.runInContext(read('progress-data.js'),context);vm.runInContext(read('diary-backup.js'),context);
const data=vm.runInContext('ProgressData',context),backup=vm.runInContext('DiaryBackup',context),today='2026-11-29',norm={k:2000,p:120},options={today,norm};
const base=()=>({log:{},foodDays:{},wk:[],wkGoal:3,wkCardioGoal:90});
const food=(state,day,k=2000,p=120)=>state.log[day]=[{k,p,f:200,c:0}];
test('day units handle Russian plurals including teens and compound numbers',()=>{for(const [n,word] of [[0,'дней'],[1,'день'],[2,'дня'],[4,'дня'],[5,'дней'],[11,'дней'],[14,'дней'],[21,'день'],[22,'дня'],[25,'дней'],[101,'день'],[111,'дней']])assert.equal(data.dayCount(n),n+' '+word)});
test('weekly results use elapsed calendar days automatically, keeping today and future days out of totals',()=>{
 const state=base();for(const day of ['2026-11-23','2026-11-24','2026-11-26','2026-11-28'])food(state,day);food(state,'2026-11-25',2450);food(state,today,1000,50);
 const week=data.nutritionWeek(state,options);assert.deepEqual(JSON.parse(JSON.stringify(week.counts)),{good:4,off:1,unknown:1,pending:1,future:0});assert.equal(week.days[2].reasons[0].delta,250);
 const monday=data.nutritionWeek(state,{...options,today:'2026-11-30'});assert.equal(monday.counts.pending,1);assert.equal(monday.counts.future,6);assert.equal(monday.counts.off,0);
});

test('past-day calorie and protein boundaries stay inclusive; fat and water do not affect the outcome',()=>{
 const state=base(),day='2026-11-28';for(const [k,p,status] of [[1800,108,'good'],[2200,108,'good'],[1799,120,'off'],[2201,120,'off'],[2000,107.9,'off'],[2000,108,'good']]){food(state,day,k,p);assert.equal(data.nutritionDay(state,day,options).status,status)}food(state,day,2000,107.99);assert.equal(data.nutritionDay(state,day,options).status,'good');
});

test('legacy manual flags cannot finalize today or prevent an elapsed day from being evaluated',()=>{
 const state=base(),past='2026-11-28';food(state,today);state.foodDays[today]={complete:true,...norm};assert.equal(data.nutritionDay(state,today,options).status,'pending');food(state,past,200,5);state.foodDays[past]={complete:false,...norm};assert.equal(data.nutritionDay(state,past,options).status,'off');assert.equal(data.nutritionDay(state,past,options).complete,true);
 state.log[past]=[];assert.equal(data.nutritionDay(state,past,options).status,'unknown');state.log[past]=[{k:NaN,p:30}];assert.equal(data.nutritionDay(state,past,options).status,'unknown');food(state,'2026-11-30');assert.equal(data.nutritionDay(state,'2026-11-30',options).status,'future');
});

test('targets follow the live plan during today and freeze once the calendar day has passed',()=>{
 const state=base();food(state,today);assert.equal(data.captureTargets(state,options),true);assert.equal(state.foodDays[today].complete,false);const changed={today,norm:{k:1500,p:200}};assert.equal(data.captureTargets(state,changed),true);assert.equal(data.nutritionDay(state,today,changed).target.k,1500);assert.equal(data.nutritionDay(state,today,changed).status,'pending');
 const next={today:'2026-11-30',norm:{k:1800,p:130}};assert.equal(data.captureTargets(state,next),true);assert.equal(state.foodDays[today].complete,true);assert.equal(state.foodDays[today].k,1500);assert.equal(data.nutritionDay(state,today,next).status,'off');food(state,today,1500,200);assert.equal(data.nutritionDay(state,today,next).status,'good');assert.equal(state.foodDays[today].k,1500);
});

test('automatic target capture migrates legacy flags but does not invent entries for empty, invalid or future dates',()=>{
 const state=base();food(state,'2026-11-28');state.foodDays['2026-11-28']={complete:false,k:1800,p:110};state.log['2026-11-27']=[];food(state,'2026-11-30');food(state,'2026-02-30');assert.equal(data.captureTargets(state,options),true);assert.equal(state.foodDays['2026-11-28'].complete,true);assert.equal(state.foodDays['2026-11-28'].k,1800);assert.equal(Object.keys(state.foodDays).length,1);assert.equal(data.captureTargets(state,options),false);
 assert.equal(data.captureTargets(base(),{today,norm:{k:NaN,p:100}}),false);
});

test('two same-day sessions stay separate without inventing a second strength day or double cardio minutes',()=>{
 const state=base();state.wk=[{id:'a',d:today,t:['str'],m:45},{id:'b',d:today,t:['str','cardio'],m:60,cardioMinutes:20},{id:'c',d:'2026-11-28',t:['cardio'],m:30},{id:'b',d:today,t:['str','cardio'],m:60,cardioMinutes:20},{id:'future',d:'2026-11-30',t:['cardio'],m:90}];
 const week=data.trainingWeek(state,{today});assert.equal(week.count,3);assert.equal(week.strengthDays,1);assert.equal(week.cardioMinutes,50);assert.equal(week.unknownMixed,0);
});
test('legacy mixed workouts require an explicit split instead of guessing cardio duration',()=>{
 const state=base();state.wk=[{id:'old',d:today,t:['str','cardio'],m:90}];let week=data.trainingWeek(state,{today});assert.equal(week.unknownMixed,1);assert.equal(week.cardioMinutes,0);assert.equal(week.strengthDays,1);state.wk[0].cardioMinutes=15;week=data.trainingWeek(state,{today});assert.equal(week.unknownMixed,0);assert.equal(week.cardioMinutes,15);
 state.wkGoal=0;state.wkCardioGoal=0;week=data.trainingWeek(state,{today});assert.equal(week.targetDays,0);assert.equal(week.targetCardio,0);
});
test('backup keeps completion snapshots, optional plans and mixed workout splits; invalid additions fail',()=>{
 const state=base();food(state,today);state.log[today][0]={id:'food1',n:'Еда',m:'b',g:100,k:2000,p:120,f:20,c:100};data.captureTargets(state,options);state.wk=[{id:'wk1',d:today,t:['str','cardio'],m:45,cardioMinutes:15}];state.wkGoal=0;
 const restored=backup.parse(backup.stringify(state));assert.equal(restored.foodDays[today].k,2000);assert.equal(restored.wk[0].cardioMinutes,15);assert.equal(restored.wkCardioGoal,90);assert.equal(restored.wkGoal,0);
 for(const mutate of [s=>s.wk[0].cardioMinutes=46,s=>s.foodDays[today].k=0,s=>s.foodDays[today].complete='true',s=>s.wkCardioGoal=16]){const invalid=structuredClone(state);mutate(invalid);assert.throws(()=>backup.parse(backup.stringify(invalid)))}
});
test('the current coach context keeps body results separate and never offers an invented combined score',()=>{
 const state=base();state.profile={};state.goal={type:'abs',m:'waist',start:90,target:80,startDate:'2026-11-01'};state.meas=[{d:today,waist:87}];state.coachMode='strict';
 const vmContext=vm.createContext({S:state,today:()=>today,norm:()=>norm,f1:String,R:Math.round,GT:{abs:{u:'см'}},MN:{waist:'Талия'}});
 for(const file of ['goal-progress.js','progress-data.js','progress-ui.js','goal-ui.js'])vm.runInContext(read(file),vmContext);
 const text=vm.runInContext('goalCtx0()',vmContext);assert.match(text,/30% пути/);assert.match(text,/Общего процента питания и тренировок нет/);assert.doesNotMatch(text,/75% до|83[.,]3%|срок:|питание 50%/);
});
