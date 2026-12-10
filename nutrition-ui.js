const NutritionUI=(()=>{
 let initialized=false,timer,busy=false,again=false,generation=0,flight,clearing=false,pending=null,ready=null;
 function start(){if(!PrivateAccess.allowed)return;if(!S.nutrition){Nutrition.merge(S,NutritionSeed);for(const dish of S.foods||[])if(!dish.hidden)Nutrition.remember(S,dish,'',dish.custom?'manual':'estimate')}if(initialized||clearing)return;initialized=true;schedule(0)}
 function schedule(delay=1500){clearTimeout(timer);timer=setTimeout(sync,delay)}
 async function sync(){
  if(!PrivateAccess.allowed||clearing)return;if(busy){again=true;return}busy=true;const version=generation;
  flight=(async()=>{try{const data=JSON.parse(await callAPI({mode:'nutrition',rows:Nutrition.store(S).rows.filter(r=>r.origin==='manual'||r.origin==='estimate')}));if(version===generation){Nutrition.merge(S,data.rows);save()}}catch{/* The local database remains usable offline; retry on the next edit/open. */}
  finally{busy=false;if(again&&!clearing){again=false;schedule(6000)}}})();return flight;
 }
 async function clear(){generation++;clearing=true;clearTimeout(timer);again=false;try{await flight;await callAPI({mode:'nutrition',clear:true})}catch{toast('Данные на устройстве удалены. Не удалось очистить пищевой кэш на сервере — повторите при подключении к интернету.',{type:'warning'})}finally{clearing=false;initialized=false}}
 function requestChoice(text,query){
  const host=document.getElementById('nutrition-choice');if(!host)return false;
  if(query.group){
   pending={text,query};host.dataset.text=text;host.hidden=false;
   host.innerHTML=`<span>${esc(FoodWeight.prompt(query))}</span><div>${query.options.map(([id,label])=>`<button type="button" onclick="NutritionUI.choose('${id}')">${label}</button>`).join('')}<button type="button" onclick="NutritionUI.back()">Вернуться к вводу</button></div><small>Привычка для «${esc(FoodWeight.groups[query.group])}»: ${query.count||0} из 5 одинаковых подтверждений подряд. До выбора еда не записывается.</small>`;
   return true;
  }
  const grain=query.family!=='chicken';
  host.hidden=false;host.innerHTML=`<span>Вес до или после приготовления?</span><div>${(grain?[['raw','Сухой продукт'],['boiled','Готовая каша']]:[['raw','Сырое'],['boiled','Варёное'],['fried','Жареное'],['baked','Запечённое'],['braised','Тушёное']]).map(([id,label])=>`<button type="button" onclick="NutritionUI.choose('${id}')">${label}</button>`).join('')}<button type="button" onclick="NutritionUI.back()">Вернуться к вводу</button></div><small>Запомню выбор для ${ {rice:'риса',buckwheat:'гречки',oats:'овсяных хлопьев',chicken:'куриного филе'}[query.family]||'этого продукта'}. Явное уточнение в сообщении всегда важнее.</small>`;
  host.dataset.text=text;return true;
 }
 function requestBatch(text,plan,onReady,onCancel){
  pending={text,plan,onReady,onCancel};drawBatch();return true;
 }
 function drawBatch(){
  const host=document.getElementById('nutrition-choice');if(!host||!pending?.plan)return;
  const {plan}=pending;host.hidden=false;
  host.innerHTML=`<span>Уточним вес продуктов</span>${plan.items.map((item,i)=>`<div class="weight-item"><strong>${esc(item.row?.n||(item.choice?FoodWeight.groups[item.choice.group]+' · '+item.choice.g+' г':item.action?.name||item.text))}</strong>${item.choice?`<small>${esc(FoodWeight.prompt(item.choice))}</small><div>${item.choice.options.map(([id,label])=>`<button type="button" onclick="NutritionUI.chooseItem(${i},'${id}')">${label}</button>`).join('')}</div>`:item.blocked?`<small>${esc(item.blocked)}</small>`:item.row?`<small>${esc(FoodWeight.label(item.row.weightBasis))}</small>`:'<small>Готово к расчёту</small>'}</div>`).join('')}<div><button type="button" onclick="NutritionUI.finishBatch()" ${plan.items.some(x=>x.choice||x.blocked)?'disabled':''}>Продолжить</button><button type="button" onclick="NutritionUI.back()">Вернуться к вводу</button></div><small>Все продукты будут записаны вместе после уточнений.</small>`;
 }
 function chooseItem(index,method){if(!pending?.plan||document.getElementById('nutrition-choice')?.hidden)return;const item=pending.plan.items[index];if(item&&FoodWeight.select(S,item,method))drawBatch()}
 function finishBatch(){
  if(!pending?.plan||pending.plan.items.some(x=>x.choice||x.blocked))return;
  const task=pending,input=document.getElementById('ai');
  if(!task.onReady&&Nutrition.norm(val(input))!==Nutrition.norm(task.text)){cancel();sendFood();return}
  cancel();if(task.onReady)task.onReady(task.plan);else{ready=task.plan;sendFood()}
 }
 function take(text){const plan=ready;ready=null;return plan&&Nutrition.norm(plan.text)===Nutrition.norm(text)?plan:null}
 function cancel(){pending=null;const host=document.getElementById('nutrition-choice');if(host){host.hidden=true;host.innerHTML=''}}
 function block(text,message){const host=document.getElementById('nutrition-choice');if(!host)return;pending=null;host.hidden=false;host.innerHTML=`<span>${esc(message)}</span><div><button type="button" onclick="NutritionUI.back()">Вернуться к вводу</button></div>`}
 function back(){const task=pending,draft=task?.onReady?task.text:null;cancel();task?.onCancel?.();const input=document.getElementById('ai');if(input){if(draft&&!val(input))input.textContent=draft;input.focus();kbSync(1);sbtn(input)}}
 function choose(method){
  const host=document.getElementById('nutrition-choice'),input=document.getElementById('ai');if(!host||host.hidden||!input)return;
  if(pending){
   const task=pending;if(!task.query.options.some(([id])=>id===method))return;
   if(method==='cooked'){
    requestChoice(task.text,{...task.query,stage:'method',options:FoodWeight.options(task.query,'cooked')});pending.edit=task.edit;pending.resume=task.resume;return;
   }
   if(task.resume){const local=FoodWeight.prepare(S,FoodWeight.choose(task.resume.text,method));if(local.row&&completeWeightJob(task.resume,local.row))cancel();return}
   if(task.edit){
    const entry=items(task.edit.day).find(e=>e.id===task.edit.id);if(!entry){cancel();return}
    const before=structuredClone(S);
    if(!FoodWeight.change(S,entry,method))return;
    if(!save()){S=before;toast('Не удалось сохранить изменение. Запись оставлена без изменений.',{type:'warning'});return}
    cancel();loadHist();return;
   }
   if(Nutrition.norm(val(input))!==Nutrition.norm(task.text)){cancel();sendFood();return}
   const text=FoodWeight.choose(task.text,method);cancel();input.textContent=text;kbSync(1);sendFood();return;
  }
  if(Nutrition.norm(val(input))!==Nutrition.norm(host.dataset.text)){cancel();sendFood();return}const text=Nutrition.choose(S,host.dataset.text,method);cancel();input.textContent=text;kbSync(1);save();sendFood();
 }
 function edit(day,id){const entry=items(day).find(e=>e.id===id),q=entry?.weightBasis;if(!q)return;requestChoice('',{...q,stage:'basis',count:FoodWeight.count(S,q.group),options:FoodWeight.options(q)});pending.edit={day,id}}
 function resume(job,query){requestChoice(job.text,query);pending.resume=job}
 function reset(){const n=Nutrition.store(S);n.defaults={};n.weightHabits={};save();toast('Привычки веса сброшены. Для каждой группы нужны пять одинаковых подтверждений подряд.')}
 function manual(dish){Nutrition.remember(S,dish,'','manual');schedule()}
 return {start,schedule,requestChoice,requestBatch,chooseItem,finishBatch,take,choose,cancel,back,reset,manual,clear,block,edit,resume};
})();
