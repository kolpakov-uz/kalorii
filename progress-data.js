// Independent measurements, completed nutrition days and weekly training totals.
const ProgressData=(()=>{
 const finite=v=>typeof v==='number'&&Number.isFinite(v),round=v=>Math.round(v*10)/10;
 function validDate(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'0001-01-01')return false;const date=new Date(day+'T12:00:00');return Number.isFinite(date.getTime())&&date.toLocaleDateString('sv')===day}
 function shift(day,n){const date=new Date(day+'T12:00:00');date.setDate(date.getDate()+n);return date.toLocaleDateString('sv')}
 function weekStart(day){const date=new Date(day+'T12:00:00');date.setDate(date.getDate()-(date.getDay()+6)%7);return date.toLocaleDateString('sv')}
 function dayCount(n){const value=Math.abs(n),lastTwo=value%100,last=value%10;return n+' '+(lastTwo>=11&&lastTwo<=14?'дней':last===1?'день':last>=2&&last<=4?'дня':'дней')}
 function policy(value){return value?.v===1&&typeof value.loss==='boolean'&&finite(value.minK)&&value.minK>0&&typeof value.estimated==='boolean'?{v:1,loss:value.loss,minK:value.minK,estimated:value.estimated}:null}
 function target(value){
  if(!value||!finite(value.k)||value.k<=0||!finite(value.p)||value.p<0)return null;
  const result={k:value.k,p:value.p};if(finite(value.f)&&value.f>0)result.f=value.f;const saved=policy(value.policy);if(saved)result.policy=saved;return result;
 }
 function profilePolicy(state,estimated){
  const p=state.profile;if(!p||!['m','f'].includes(p.sex)||!finite(p.a)||p.a<18||p.a>100||!finite(p.h)||p.h<120||p.h>230||!finite(p.w)||p.w<35||p.w>250||![1.2,1.375,1.55,1.725].includes(p.act))return null;
  const maintenance=(10*p.w+6.25*p.h-5*p.a+(p.sex==='m'?5:-161))*p.act;
  // A conservative product warning, not a clinical boundary of safety. Never use resting expenditure as an intake floor.
  const minK=Math.ceil(Math.max(p.sex==='m'?1500:1200,maintenance*.7)/10)*10;
  const loss=p.goal!=='gain'&&(p.goal==='lose'||p.goal==='abs'||['lose','abs','fat'].includes(state.goal?.type))&&p.w/(p.h/100)**2>=18.5;
  return {v:1,loss,minK,estimated};
 }
 function dayTarget(state,day,today,norm){
  const saved=target(state.foodDays?.[day]),current=target(norm),plan=day===today?(current||saved):(saved||current);if(!plan)return null;
  const result={...plan};if(!result.f&&current?.f)result.f=round(current.f*plan.k/current.k);
  if(!result.policy||day===today){const next=profilePolicy(state,day!==today);if(next)result.policy=next;else delete result.policy}
  return result;
 }
 function dayBase(state,day,{today,norm}){
  const rows=Array.isArray(state.log?.[day])?state.log[day]:[],savedTarget=target(state.foodDays?.[day]),plan=dayTarget(state,day,today,norm);
  const usable=rows.every(row=>finite(row.k)&&row.k>=0&&finite(row.p)&&row.p>=0);
  const fatKnown=rows.every(row=>finite(row.f)&&row.f>=0),totals=rows.reduce((sum,row)=>({k:sum.k+(finite(row.k)?row.k:0),p:sum.p+(finite(row.p)?row.p:0),f:sum.f+(finite(row.f)&&row.f>=0?row.f:0)}),{k:0,p:0,f:0});
  totals.k=round(totals.k);totals.p=round(totals.p);
  const result={day,count:rows.length,k:totals.k,p:totals.p,f:fatKnown?round(totals.f):null,target:plan,savedTarget:!!savedTarget,complete:validDate(day)&&day<today,reasons:[]};
  if(!validDate(day)||day>today)return {...result,status:'future'};
  if(day===today)return {...result,status:'pending'};
  if(!rows.length||!usable||!plan)return {...result,status:'unknown'};
  return {...result,status:'ready'};
 }
 function nutritionDay(state,day,options){
  const result=dayBase(state,day,options);if(result.status!=='ready')return result;
  const {target:plan}=result,{k,p,f}=result,minK=plan.k*.9,maxK=plan.k*1.1,minP=plan.p*.9;
  const low=k<minK-1e-7,belowFloor=!!plan.policy&&k<plan.policy.minK-1e-7;
  if(low||belowFloor){
   const prior=[];for(let i=1;i<=6;i++){const previous=dayBase(state,shift(day,-i),options);if(previous.status==='ready'&&(previous.k<previous.target.k*.9-1e-7||(previous.target.policy&&previous.k<previous.target.policy.minK-1e-7)))prior.push(previous.day)}
   result.low={allowed:false,count:prior.length+1,previous:prior.sort(),floor:plan.policy?.minK??null,estimated:plan.policy?.estimated??true};
   if(belowFloor){result.reasons.push({code:'calories_floor',delta:round(plan.policy.minK-k)});if(plan.policy.loss&&prior.length)result.reasons.push({code:'calories_repeat',count:prior.length+1})}
   else if(low){
    const eligible=plan.policy?.loss&&plan.p>0&&finite(plan.f)&&plan.f>0;
    if(!eligible)result.reasons.push({code:'calories_low',delta:round(minK-k)});
    else{
     if(prior.length)result.reasons.push({code:'calories_repeat',count:prior.length+1});
     if(f===null)result.reasons.push({code:'fat_unknown'});
     else if(f<plan.f*.9-1e-7)result.reasons.push({code:'fat_low',delta:round(plan.f*.9-f)});
     else if(f>plan.f*1.1+1e-7)result.reasons.push({code:'fat_high',delta:round(f-plan.f*1.1)});
     result.low.allowed=!result.reasons.length&&p>=minP-1e-7;
    }
   }
  }
  if(k>maxK+1e-7)result.reasons.push({code:'calories_high',delta:round(k-maxK)});
  if(p<minP-1e-7)result.reasons.push({code:'protein_low',delta:round(minP-p)});
  return {...result,status:result.reasons.length?'off':'good'};
 }
 function nutritionWeek(state,{today,start=weekStart(today),norm}){
  const days=Array.from({length:7},(_,i)=>nutritionDay(state,shift(start,i),{today,norm})),counts={good:0,off:0,unknown:0,pending:0,future:0};
  for(const day of days)counts[day.status]++;
  return {start,end:shift(start,6),days,counts};
 }
 function captureTargets(state,{today,norm}){
  const fallback=target(norm);if(!validDate(today)||!fallback)return false;let changed=false;
  for(const [day,rows] of Object.entries(state.log||{})){
   if(!validDate(day)||day>today||!Array.isArray(rows)||!rows.length)continue;
   const saved=state.foodDays?.[day],plan=dayTarget(state,day,today,norm),complete=day<today,next={complete,...plan};
   if(saved&&JSON.stringify(saved)===JSON.stringify(next))continue;
   if(!state.foodDays||typeof state.foodDays!=='object'||Array.isArray(state.foodDays))state.foodDays={};
   state.foodDays[day]=next;changed=true;
  }
  return changed;
 }
 function workoutParts(row){
  const types=[...new Set((Array.isArray(row.t)?row.t:[row.t]).filter(value=>['str','abs','cardio'].includes(value)))],strength=types.some(value=>value!=='cardio'),cardio=types.includes('cardio');
  if(!finite(row.m)||row.m<=0)return {types,strength:false,cardioMinutes:0,unknown:false};
  if(!cardio)return {types,strength,cardioMinutes:0,unknown:false};
  if(!strength)return {types,strength:false,cardioMinutes:row.m,unknown:false};
  const known=finite(row.cardioMinutes)&&row.cardioMinutes>=0&&row.cardioMinutes<=row.m;
  return {types,strength:known?row.m-row.cardioMinutes>0:true,cardioMinutes:known?row.cardioMinutes:0,unknown:!known};
 }
 function trainingWeek(state,{today,start=weekStart(today)}){
  const end=shift(start,6),seen=new Set(),rows=[];
  for(const row of state.wk||[]){if(!validDate(row.d)||row.d<start||row.d>end||row.d>today||!finite(row.m)||row.m<=0)continue;if(row.id&&seen.has(row.id))continue;if(row.id)seen.add(row.id);rows.push({...row,parts:workoutParts(row)})}
  const targetDays=Number.isInteger(state.wkGoal)&&state.wkGoal>=0&&state.wkGoal<=7?state.wkGoal:3,targetCardio=Number.isInteger(state.wkCardioGoal)&&state.wkCardioGoal>=0&&state.wkCardioGoal<=1260&&state.wkCardioGoal%15===0?state.wkCardioGoal:90;
  return {start,end,rows:rows.sort((a,b)=>b.d.localeCompare(a.d)),count:rows.length,strengthDays:new Set(rows.filter(row=>row.parts.strength).map(row=>row.d)).size,cardioMinutes:round(rows.reduce((sum,row)=>sum+row.parts.cardioMinutes,0)),unknownMixed:rows.filter(row=>row.parts.unknown).length,targetDays,targetCardio};
 }
 return {validDate,shift,weekStart,dayCount,nutritionDay,nutritionWeek,captureTargets,workoutParts,trainingWeek};
})();
