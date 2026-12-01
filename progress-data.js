// Independent measurements, completed nutrition days and weekly training totals.
const ProgressData=(()=>{
 const finite=v=>typeof v==='number'&&Number.isFinite(v),round=v=>Math.round(v*10)/10;
 function validDate(day){if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||day<'0001-01-01')return false;const date=new Date(day+'T12:00:00');return Number.isFinite(date.getTime())&&date.toLocaleDateString('sv')===day}
 function shift(day,n){const date=new Date(day+'T12:00:00');date.setDate(date.getDate()+n);return date.toLocaleDateString('sv')}
 function weekStart(day){const date=new Date(day+'T12:00:00');date.setDate(date.getDate()-(date.getDay()+6)%7);return date.toLocaleDateString('sv')}
 function dayCount(n){const value=Math.abs(n),lastTwo=value%100,last=value%10;return n+' '+(lastTwo>=11&&lastTwo<=14?'дней':last===1?'день':last>=2&&last<=4?'дня':'дней')}
 function target(value){return value&&finite(value.k)&&value.k>0&&finite(value.p)&&value.p>=0?{k:value.k,p:value.p}:null}
 function nutritionDay(state,day,{today,norm}){
  const rows=Array.isArray(state.log?.[day])?state.log[day]:[],record=state.foodDays?.[day],savedTarget=target(record),plan=day===today?(target(norm)||savedTarget):(savedTarget||target(norm));
  const usable=rows.every(row=>finite(row.k)&&row.k>=0&&finite(row.p)&&row.p>=0);
  const totals=rows.reduce((sum,row)=>({k:sum.k+(finite(row.k)?row.k:0),p:sum.p+(finite(row.p)?row.p:0)}),{k:0,p:0});
  totals.k=round(totals.k);totals.p=round(totals.p);
  const result={day,count:rows.length,k:round(totals.k),p:round(totals.p),target:plan,savedTarget:!!savedTarget,complete:validDate(day)&&day<today,reasons:[]};
  if(!validDate(day)||day>today)return {...result,status:'future'};
  if(day===today)return {...result,status:'pending'};
  if(!rows.length||!usable||!plan)return {...result,status:'unknown'};
  const minK=plan.k*.9,maxK=plan.k*1.1,minP=plan.p*.9;
  if(totals.k<minK-1e-7)result.reasons.push({code:'calories_low',delta:round(minK-totals.k)});
  if(totals.k>maxK+1e-7)result.reasons.push({code:'calories_high',delta:round(totals.k-maxK)});
  if(totals.p<minP-1e-7)result.reasons.push({code:'protein_low',delta:round(minP-totals.p)});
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
   const saved=state.foodDays?.[day],plan=day===today?fallback:(target(saved)||fallback),complete=day<today;
   if(target(saved)&&saved.complete===complete&&saved.k===plan.k&&saved.p===plan.p)continue;
   if(!state.foodDays||typeof state.foodDays!=='object'||Array.isArray(state.foodDays))state.foodDays={};
   state.foodDays[day]={complete,...plan};changed=true;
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
