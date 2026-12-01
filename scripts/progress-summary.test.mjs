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

const flexNorm={k:2340,p:160,f:60},flexOptions={today,norm:flexNorm};
const flexState=()=>({...base(),profile:{sex:'m',a:30,h:180,w:80,act:1.55,goal:'abs'},goal:{type:'abs',m:'waist',start:90,target:80,startDate:'2026-11-01'}});
function flexFood(state,day,k=2000,p=148,f=58){food(state,day,k,p);state.log[day][0].f=f}
const codes=result=>result.reasons.map(reason=>reason.code);

test('one moderate deficit is successful for fat loss with the individual calorie floor and sufficient macros',()=>{
 const state=flexState();flexFood(state,'2026-11-28');const result=data.nutritionDay(state,'2026-11-28',flexOptions);
 assert.equal(result.status,'good');assert.equal(result.low.allowed,true);assert.equal(result.low.count,1);assert.equal(result.low.floor,1940);assert.equal(result.f,58);assert.deepEqual(Array.from(codes(result)),[]);
 assert.equal(data.nutritionWeek(state,flexOptions).counts.good,1);
});

test('the rolling seven-day window includes the previous Sunday and never withdraws the first day retroactively',()=>{
 const state=flexState(),opts={today:'2026-11-30',norm:flexNorm};for(const day of ['2026-11-22','2026-11-23','2026-11-24'])flexFood(state,day);
 assert.equal(data.nutritionDay(state,'2026-11-22',opts).status,'good');for(const [day,count] of [['2026-11-23',2],['2026-11-24',3]]){const result=data.nutritionDay(state,day,opts);assert.equal(result.status,'off');assert.equal(result.low.count,count);assert.ok(codes(result).includes('calories_repeat'))}
 assert.equal(data.nutritionWeek(state,{...opts,start:'2026-11-23'}).counts.off,2);
});

test('a deficit six days ago counts but one seven days ago releases the allowance',()=>{
 const state=flexState();flexFood(state,'2026-11-21');flexFood(state,'2026-11-28');assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');
 flexFood(state,'2026-11-22');let result=data.nutritionDay(state,'2026-11-28',flexOptions);assert.equal(result.status,'off');assert.equal(result.low.count,2);delete state.log['2026-11-22'];assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');
});

test('an intake below the individual floor never receives the exception and consumes a low day in later windows',()=>{
 const state=flexState();flexFood(state,'2026-11-27',1666);flexFood(state,'2026-11-28');let result=data.nutritionDay(state,'2026-11-27',flexOptions);assert.equal(result.status,'off');assert.equal(result.low.allowed,false);assert.ok(codes(result).includes('calories_floor'));
 result=data.nutritionDay(state,'2026-11-28',flexOptions);assert.equal(result.low.count,2);assert.ok(codes(result).includes('calories_repeat'));
});

test('calorie floor and protein and fat boundaries are inclusive and preserve normal-day rules',()=>{
 const state=flexState(),day='2026-11-28';for(const [k,p,f,status] of [[1940,144,54,'good'],[1939.9,144,54,'off'],[2000,144,66,'good'],[2000,143.9,58,'off'],[2000,148,53.9,'off'],[2000,148,66.1,'off'],[2106,144,0,'good'],[2574,144,0,'good'],[2574.1,148,58,'off']]){flexFood(state,day,k,p,f);assert.equal(data.nutritionDay(state,day,flexOptions).status,status,[k,p,f].join(','))}
});

test('the adult sex-specific reference prevents a low estimated expenditure from removing the lower limit',()=>{
 for(const [sex,k,expected] of [['m',1700,1500],['f',1500,1200]]){const state=flexState();state.profile={...state.profile,sex,h:150,w:50,act:1.2};flexFood(state,'2026-11-28',expected,100,40);const opts={today,norm:{k,p:100,f:40}},result=data.nutritionDay(state,'2026-11-28',opts);assert.equal(result.low.floor,expected);assert.equal(result.status,'good');state.log['2026-11-28'][0].k=expected-1;assert.ok(codes(data.nutritionDay(state,'2026-11-28',opts)).includes('calories_floor'))}
});

test('incomplete fat data or a missing fat plan cannot grant a calorie exception',()=>{
 const state=flexState(),day='2026-11-28';flexFood(state,day);delete state.log[day][0].f;let result=data.nutritionDay(state,day,flexOptions);assert.equal(result.status,'off');assert.ok(codes(result).includes('fat_unknown'));
 flexFood(state,day);result=data.nutritionDay(state,day,{today,norm:{k:2340,p:160}});assert.equal(result.status,'off');assert.equal(result.low.allowed,false);
 state.log[day][0].f=NaN;result=data.nutritionDay(state,day,flexOptions);assert.equal(result.status,'off');assert.ok(codes(result).includes('fat_unknown'));
});

test('gain, maintenance without a fat-loss goal, minors and incomplete profiles do not get an exception',()=>{
 for(const alter of [s=>s.profile.goal='gain',s=>{s.profile.goal='keep';s.goal=null},s=>s.profile.a=17,s=>delete s.profile.h,s=>s.profile.w=45]){const state=flexState();alter(state);flexFood(state,'2026-11-28');assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'off')}
 const state=flexState();state.profile.goal='keep';flexFood(state,'2026-11-28');assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');
});

test('strong under-eating also fails inside an unusually low custom target range',()=>{
 const state=flexState();flexFood(state,'2026-11-28',1666);const result=data.nutritionDay(state,'2026-11-28',{today,norm:{k:1700,p:160,f:60}});assert.equal(result.status,'off');assert.ok(codes(result).includes('calories_floor'));
});

test('a low day that failed protein or fat requirements still counts as a deficit on the next day',()=>{
 const state=flexState();flexFood(state,'2026-11-27',2000,100,30);flexFood(state,'2026-11-28');assert.equal(data.nutritionDay(state,'2026-11-27',flexOptions).status,'off');assert.ok(codes(data.nutritionDay(state,'2026-11-28',flexOptions)).includes('calories_repeat'));
});

test('editing or deleting an earlier entry recalculates later decisions without mutating diary data',()=>{
 const state=flexState();flexFood(state,'2026-11-27');flexFood(state,'2026-11-28');const before=JSON.stringify(state);assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'off');assert.equal(JSON.stringify(state),before);
 state.log['2026-11-27'][0].k=2340;assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');state.log['2026-11-27'][0].k=2000;assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'off');delete state.log['2026-11-27'];assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');
});

test('today and future dates cannot receive or consume a finalized exception and empty days remain unknown',()=>{
 const state=flexState();flexFood(state,today);flexFood(state,'2026-11-30');flexFood(state,'2026-11-28');assert.equal(data.nutritionDay(state,today,flexOptions).status,'pending');assert.equal(data.nutritionDay(state,'2026-11-30',flexOptions).status,'future');assert.equal(data.nutritionDay(state,'2026-11-28',flexOptions).status,'good');assert.equal(data.nutritionDay(state,'2026-11-27',flexOptions).status,'unknown');
});

test('year boundaries and leap days keep the same rolling window',()=>{
 for(const [first,last,current] of [['2026-12-31','2027-01-01','2027-01-02'],['2028-02-29','2028-03-01','2028-03-02']]){const state=flexState();flexFood(state,first);flexFood(state,last);assert.equal(data.nutritionDay(state,last,{today:current,norm:flexNorm}).low.count,2)}
});

test('daily snapshots freeze calorie floor, fat plan and goal across later profile changes',()=>{
 const state=flexState();flexFood(state,today);assert.equal(data.captureTargets(state,flexOptions),true);assert.equal(state.foodDays[today].policy.estimated,false);const frozen=JSON.stringify(state.foodDays[today].policy);
 state.profile={...state.profile,w:100,act:1.725,goal:'gain'};const next={today:'2026-11-30',norm:{k:3000,p:180,f:90}};flexFood(state,'2026-11-30',3000,180,90);data.captureTargets(state,next);assert.equal(JSON.stringify(state.foodDays[today].policy),frozen);assert.equal(state.foodDays[today].f,60);assert.equal(data.nutritionDay(state,today,next).status,'good');assert.equal(state.foodDays['2026-11-30'].policy.loss,false);assert.equal(data.nutritionDay(state,'2026-11-30',next).status,'pending');
});

test('legacy target migration preserves saved calories and protein, marks estimates and is idempotent',()=>{
 const state=flexState(),day='2026-11-28';flexFood(state,day);state.foodDays[day]={complete:false,k:2000,p:120};assert.equal(data.captureTargets(state,flexOptions),true);const snapshot=state.foodDays[day];assert.equal(snapshot.k,2000);assert.equal(snapshot.p,120);assert.equal(snapshot.f,51.3);assert.equal(snapshot.policy.estimated,true);assert.equal(data.captureTargets(state,flexOptions),false);
 state.profile.act=1.2;data.captureTargets(state,flexOptions);assert.equal(state.foodDays[day].policy.minK,snapshot.policy.minK);
});

test('backup retains new snapshots and rejects malformed optional policy metadata',()=>{
 const state=flexState();flexFood(state,today);Object.assign(state.log[today][0],{id:'flex-food',n:'Еда',m:'b',g:100});data.captureTargets(state,flexOptions);const restored=backup.parse(backup.stringify(state));assert.deepEqual(restored.foodDays[today].policy,state.foodDays[today].policy);assert.equal(restored.foodDays[today].f,60);
 for(const alter of [s=>s.foodDays[today].policy.minK=0,s=>s.foodDays[today].policy.v=2,s=>s.foodDays[today].policy.loss='true',s=>s.foodDays[today].policy.estimated='false',s=>s.foodDays[today].f=-1]){const invalid=structuredClone(state);alter(invalid);assert.throws(()=>backup.parse(backup.stringify(invalid)))}
});
