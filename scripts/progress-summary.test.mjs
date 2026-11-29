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
test('weekly counts distinguish confirmed results, missing data, pending today and future days',()=>{
 const state=base();for(const day of ['2026-11-23','2026-11-24','2026-11-26','2026-11-28']){food(state,day);assert(data.confirmDay(state,day,options))}food(state,'2026-11-25',2450);data.confirmDay(state,'2026-11-25',options);food(state,today,1000,50);
 const week=data.nutritionWeek(state,options);assert.deepEqual(JSON.parse(JSON.stringify(week.counts)),{good:4,off:1,unknown:1,pending:1,future:0});assert.equal(week.days[2].reasons[0].delta,250);
 const monday=data.nutritionWeek(state,{...options,today:'2026-11-30'});assert.equal(monday.counts.pending,1);assert.equal(monday.counts.future,6);assert.equal(monday.counts.off,0);
});
test('success has lower and upper calorie bounds and a protein minimum; water and fat do not change the result',()=>{
 const state=base();for(const [k,p,status] of [[1800,108,'good'],[2200,108,'good'],[1799,120,'off'],[2201,120,'off'],[2000,107.9,'off'],[2000,108,'good']]){food(state,today,k,p);data.confirmDay(state,today,options);assert.equal(data.nutritionDay(state,today,options).status,status)}
 food(state,today,2000,107.99);assert.equal(data.nutritionDay(state,today,options).status,'good');
});
test('a meal entry never proves a complete diary and missing days are not failures',()=>{
 const state=base();food(state,'2026-11-28',200,5);assert.equal(data.nutritionDay(state,'2026-11-28',options).status,'unknown');assert.equal(data.nutritionDay(state,today,options).status,'pending');assert.equal(data.confirmDay(state,today,options),false);assert.equal(data.confirmDay(state,'2026-11-30',options),false);
 state.log[today]=[{k:NaN,p:30}];assert.equal(data.confirmDay(state,today,options),false);
});
test('completed days keep their saved targets through profile changes, edits and undoing completion',()=>{
 const state=base();food(state,'2026-11-28');data.confirmDay(state,'2026-11-28',options);const changed={today,norm:{k:1500,p:200}};
 assert.equal(data.nutritionDay(state,'2026-11-28',changed).status,'good');food(state,'2026-11-28',2500);assert.equal(data.nutritionDay(state,'2026-11-28',changed).status,'off');data.confirmDay(state,'2026-11-28',changed,false);assert.equal(data.nutritionDay(state,'2026-11-28',changed).status,'unknown');data.confirmDay(state,'2026-11-28',changed,true);assert.equal(state.foodDays['2026-11-28'].k,2000);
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
 const state=base();food(state,today);state.log[today][0]={id:'food1',n:'Еда',m:'b',g:100,k:2000,p:120,f:20,c:100};data.confirmDay(state,today,options);state.wk=[{id:'wk1',d:today,t:['str','cardio'],m:45,cardioMinutes:15}];state.wkGoal=0;
 const restored=backup.parse(backup.stringify(state));assert.equal(restored.foodDays[today].k,2000);assert.equal(restored.wk[0].cardioMinutes,15);assert.equal(restored.wkCardioGoal,90);assert.equal(restored.wkGoal,0);
 for(const mutate of [s=>s.wk[0].cardioMinutes=46,s=>s.foodDays[today].k=0,s=>s.foodDays[today].complete='true',s=>s.wkCardioGoal=16]){const invalid=structuredClone(state);mutate(invalid);assert.throws(()=>backup.parse(backup.stringify(invalid)))}
});
test('the current coach context keeps body results separate and never offers an invented combined score',()=>{
 const state=base();state.profile={};state.goal={type:'abs',m:'waist',start:90,target:80,startDate:'2026-11-01'};state.meas=[{d:today,waist:87}];state.coachMode='strict';
 const vmContext=vm.createContext({S:state,today:()=>today,norm:()=>norm,f1:String,R:Math.round,GT:{abs:{u:'см'}},MN:{waist:'Талия'}});
 for(const file of ['goal-progress.js','progress-data.js','progress-ui.js','goal-ui.js'])vm.runInContext(read(file),vmContext);
 const text=vm.runInContext('goalCtx0()',vmContext);assert.match(text,/30% пути/);assert.match(text,/Общего процента питания и тренировок нет/);assert.doesNotMatch(text,/75% до|83[.,]3%|срок:|питание 50%/);
});
