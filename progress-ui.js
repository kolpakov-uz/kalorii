const ProgressUI=(()=>{
 const state={open:false,week:null,selected:null,day:null},foodAnimations=new WeakMap(),foodTiming={duration:450,easing:'cubic-bezier(.42,0,.58,1)'};
 const motionKey='kalorii-progress-motion';let motionChoice=null;
 try{const choice=localStorage.getItem(motionKey);if(choice==='on'||choice==='off')motionChoice=choice==='on'}catch(e){}
 const arg=value=>esc(JSON.stringify(String(value)));
 const foodRules='Обычный успешный день: калории в пределах ±10% плана, белок — от 90% цели. При снижении жира допускается один день ниже этого диапазона за любые 7 дней: калории не ниже персонального ориентира, белок от 90%, жиры в пределах 90–110% плана. Проверяются предыдущие шесть дней, включая другую календарную неделю. Второй недобор за 7 дней и следующие — отклонение; сильный недобор не получает исключение даже в первый раз. Для набора массы исключение не применяется. Нижний ориентир рассчитывается для взрослых по профилю и не является медицинской границей безопасности. Вода учитывается отдельно. Оценка — по записям: учитывайте всё съеденное. Итог дня появляется завтра, дни без записей остаются без данных. Норма и порог прошедшего дня сохраняются; для старых записей без этих данных порог приблизительно восстанавливается по текущему профилю.';
 const names={good:'Успешно',off:'Неуспешно',unknown:'Без данных',pending:'Сегодня',future:'День ещё не наступил'},marks={good:'✓',off:'!',unknown:'—',pending:'…',future:'·'};
 const cap=s=>s.replace(/^./,letter=>letter.toUpperCase()),date=d=>new Date(d+'T12:00:00');
 const stamp=d=>date(d).toLocaleDateString('ru',{day:'numeric',month:'long',...(d.slice(0,4)!==today().slice(0,4)?{year:'numeric'}:{})});
 function range(start){const end=ProgressData.shift(start,6),a=date(start),b=date(end);return a.getMonth()===b.getMonth()?a.getDate()+'–'+b.toLocaleDateString('ru',{day:'numeric',month:'long'}):stamp(start)+' — '+stamp(end)}
 function alignDay(){if(!state.day||state.day===today())return;if(!state.week||state.week===ProgressData.weekStart(state.day))state.week=ProgressData.weekStart(today());if(state.selected===state.day)state.selected=today()}
 function weeks(){alignDay();const current=ProgressData.weekStart(today());if(!state.week||state.week>current)state.week=current;return ProgressData.nutritionWeek(S,{today:today(),start:state.week,norm:norm(S.profile)})}
 function training(){return ProgressData.trainingWeek(S,{today:today()})}
 function selectedDay(week){if(!week.days.some(day=>day.day===state.selected))state.selected=today()>=week.start&&today()<=week.end?today():week.end;return week.days.find(day=>day.day===state.selected)}
 function bar(value,target,label){const pc=target>0?Math.max(0,Math.min(100,value/target*100)):0;return `<div class="trk" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${R(pc)}" style="--w:${pc}%"><div class="fb"></div></div>`}
 function counts(week){return `<div class="progress-counts">${[['good','Успешно'],['off','Неуспешно'],['unknown','Без данных']].map(([key,name])=>`<div><b data-food-count="${key}">${ProgressData.dayCount(week.counts[key])}</b><span class="${key}">${name}</span></div>`).join('')}</div>`}
 function reason(day){
  if(day.status==='good')return day.low?.allowed?'Первый недобор за последние 7 дней. Белок и жиры в норме.':'Калории в диапазоне, белка достаточно.';
  if(day.status==='pending')return 'Итог питания за этот день появится завтра.';
  if(day.status==='unknown')return day.count?'Не удалось оценить записи. Проверьте данные в дневнике.':'Нет записей питания. Этот день не оценивается.';
  if(day.status==='future')return 'Этот день ещё не наступил.';
  return day.reasons.map(item=>{
   switch(item.code){
    case 'calories_high':return 'На '+f1(item.delta)+' ккал выше верхней границы.';
    case 'calories_low':return 'На '+f1(item.delta)+' ккал ниже нижней границы плана.';
    case 'calories_floor':return 'На '+f1(item.delta)+' ккал ниже персонального ориентира. Для такого недобора разовое исключение не применяется.';
    case 'calories_repeat':return (item.count===2?'Калории ниже плана второй раз за 7 дней.':'Дней с недобором за последние 7: '+item.count+'.')+' Проверьте достаточность питания.';
    case 'fat_low':return 'Для разового исключения не хватает '+f1(item.delta)+' г жиров.';
    case 'fat_high':return 'Жиры выше диапазона для исключения на '+f1(item.delta)+' г.';
    case 'fat_unknown':return 'В записях не хватает данных о жирах для разового исключения.';
    case 'protein_low':return 'До минимального количества белка не хватает '+f1(item.delta)+' г.';
    default:return '';
   }
  }).filter(Boolean).join(' ');
 }
 function dayMarkup(day){
  const calorie=day.reasons.find(item=>item.code.startsWith('calories_')),protein=day.reasons.find(item=>item.code==='protein_low'),plan=day.target;
  let title=day.status==='good'?'Оба условия выполнены':day.status==='unknown'?'Недостаточно записей':day.status==='future'?'Будущий день':'Рано подводить итог',description=reason(day);
  if(day.low){
   const codes=new Set(day.reasons.map(item=>item.code));
   title=day.low.allowed?'Разовый недобор допустим':codes.has('calories_floor')?'Калории ниже персонального ориентира':codes.has('calories_repeat')?'Недобор повторился за 7 дней':codes.has('fat_low')?'Не хватает жиров для исключения':codes.has('fat_high')?'Жиры вне диапазона для исключения':codes.has('fat_unknown')?'Недостаточно данных о жирах':protein?'Не хватает '+f1(protein.delta)+' г белка':'Калории ниже плана';
   if(plan?.f&&day.f!==null)description+=' Жиры: '+f1(day.f)+' г; для исключения '+f1(plan.f*.9)+'–'+f1(plan.f*1.1)+' г.';
   if(!day.low.allowed&&!codes.has('calories_floor')&&(!plan?.policy?.loss||!plan.f||!plan.p))description+=plan?.policy&&!plan.policy.loss?' Для этой цели разовое исключение не применяется.':' Для исключения нужны параметры профиля и норма жиров.';
   if(day.low.floor&&day.low.estimated)description+=' Порог приблизительный: по текущему профилю.';
  }else if(day.status==='off'){
   title=calorie?(calorie.code==='calories_high'?'+'+f1(calorie.delta)+' ккал к верхней границе':'−'+f1(calorie.delta)+' ккал до нижней границы'):'Не хватает '+f1(protein.delta)+' г белка';
   description=calorie?(protein?'Белка не хватает на '+f1(protein.delta)+' г. Причины статуса — калории и белок.':'Белка достаточно. Причина статуса — калории.'):'Калории в диапазоне. Причина статуса — белок.';
  }
  const metrics=day.count&&plan?`<div class="progress-kpis"><div class="progress-kpi"><b>${f1(day.k)} <small>ккал</small></b><span>План: ${f1(plan.k*.9)}–${f1(plan.k*1.1)}</span>${day.low?.floor?'<span>Нижний ориентир: '+f1(day.low.floor)+' ккал</span>':''}</div><div class="progress-kpi"><b>${f1(day.p)} <small>г белка</small></b><span>Минимум: ${f1(plan.p*.9)} г</span></div></div>`:'';
  const actions=day.status==='future'?'':`<div class="progress-day-actions"><button onclick="ProgressUI.openDiary('${day.day}')">Открыть дневник</button></div>`;
  return `<div class="progress-day-heading"><div class="progress-row"><h3>${cap(date(day.day).toLocaleDateString('ru',{weekday:'long'}))}</h3><span class="progress-muted">${stamp(day.day)}</span></div><div><span class="progress-pill ${day.status}">${names[day.status]}</span></div></div>${metrics}<div class="progress-note ${day.status}"><strong>${title}</strong><p>${description}</p></div>${actions}`;
 }
 function foodCard(){
  const week=weeks(),selected=selectedDay(week);
  return `<section class="card progress-food" aria-label="Итоги питания за неделю"><div class="progress-row"><h3>Питание на неделе</h3><button class="progress-period" title="Выбрать неделю и посмотреть правила" onclick="ProgressUI.openWeeks()" aria-label="Выбрать неделю питания" aria-haspopup="dialog">${range(week.start)}</button></div>${counts(week)}
   <button class="progress-toggle" onclick="ProgressUI.toggleFood(this)" aria-label="Дни и причины" aria-expanded="${state.open}" aria-controls="progress-food-panel"><span class="progress-toggle-label"><span data-current-label>Дни и причины</span></span><span class="progress-toggle-icon" aria-hidden="true"><span data-food-down style="opacity:${state.open?0:1}"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></span><span data-food-up style="opacity:${state.open?1:0}"><svg viewBox="0 0 24 24"><path d="m18 15-6-6-6 6"/></svg></span></span></button>
   <div id="progress-food-panel" class="progress-collapse" data-open="${state.open}" aria-hidden="${!state.open}" style="height:${state.open?'auto':'0px'}"><div class="progress-collapse-clip" ${state.open?'':'inert'}><div class="progress-collapse-content" style="opacity:${state.open?1:0};transform:translateY(${state.open?0:6}px)">

    <div class="progress-calendar" role="group" aria-label="Дни недели">${week.days.map(day=>`<button onclick="ProgressUI.selectDay('${day.day}',this)" data-progress-date="${day.day}" aria-label="${stamp(day.day)}, ${names[day.status]}" aria-pressed="${day.day===selected.day}" ${day.status==='future'?'disabled':''}><span>${cap(date(day.day).toLocaleDateString('ru',{weekday:'short'}))}</span><b>${date(day.day).getDate()}</b><span class="progress-day-mark ${day.status}" aria-hidden="true">${marks[day.status]}</span></button>`).join('')}</div>
    <div class="progress-selected-day" aria-live="polite">${dayMarkup(selected)}</div>

   </div></div></div>${reduced()?'<div class="progress-motion-notice"><p>Плавная анимация отключена настройкой устройства или приложения.</p><button onclick="ProgressUI.enableMotion(this)">Включить плавную анимацию</button></div>':''}</section>`;
 }
 function goalCard(){
  const goal=S.goal,measure=goal&&GoalProgress.measure(S,goal,today());
  if(!measure)return `<section class="card progress-goal"><h3>Выберите свою цель</h3><p class="progress-empty-goal">Вес, талия или другой замер: результат будет виден отдельно от питания и тренировок.</p><div class="g2">${Object.entries(GT).map(([key,type])=>`<button class="sm" onclick="openGoal('${key}')">${key==='abs'?'Талия':esc(type.t)}</button>`).join('')}</div></section>`;
  const unit=GT[goal.type].u,difference=measure.value-goal.start,remaining=Math.abs(goal.target-measure.value),reached=measure.percent>=100;
  const changed=difference===0?'Без изменений от старта':(difference>0?'+':'−')+f1(Math.abs(difference))+' '+unit+' от старта';
  const when=!measure.latestDate?'добавьте замер':(goal.m==='weight'&&measure.samples>1?'среднее по '+measure.samples+' замерам за 7 дней · ':'замер ')+(measure.latestDate===today()?'сегодня':stamp(measure.latestDate));
  return `<section class="card progress-goal" aria-label="Достижение цели по замерам"><div class="progress-row"><h3>${MN[goal.m]} сейчас</h3><span class="progress-badge">${changed}</span></div><div class="progress-value">${f1(measure.value)} <small>${unit}</small></div>${bar(measure.percent,100,'Путь к цели по замерам')}<div class="progress-row"><b>${f1(measure.percent)}% пути по замерам</b><span class="progress-muted">${reached?'Цель достигнута':'Осталось '+f1(remaining)+' '+unit}</span></div><button class="progress-goal-history" title="Открыть историю и настройки прогресса" onclick="ProgressUI.openDetails()" aria-label="История и настройки прогресса">Старт ${f1(goal.start)} ${unit} · цель ${f1(goal.target)} ${unit} · ${when}${measure.stale?' · нужен свежий замер':''}</button></section>`;
 }
 function workoutName(row){const parts=ProgressData.workoutParts(row);return parts.types.map(type=>({str:'Силовая',abs:'Пресс',cardio:'Кардио'})[type]).join(' + ')||'Тренировка'}
 function trainingCard(){
  const info=training(),history=info.rows.map(row=>`<div class="progress-workout-row"><div><b>${workoutName(row)}</b><small>${stamp(row.d)} · ${wkDurationLabel(row.m)}${row.parts.unknown?' · уточните время кардио':row.parts.cardioMinutes>0&&row.parts.cardioMinutes<row.m?' · кардио '+f1(row.parts.cardioMinutes)+' мин':''}</small></div><button onclick="ProgressUI.openWorkout(${arg(row.id)})" aria-label="Изменить тренировку ${stamp(row.d)}">✎</button><button onclick="ProgressUI.deleteWorkout(${arg(row.id)})" aria-label="Удалить тренировку ${stamp(row.d)}">×</button></div>`).join('');
  return `<section class="card" aria-label="Тренировки за неделю"><div class="progress-row"><h3>Тренировки на неделе</h3><span class="progress-muted">${range(info.start)}</span></div><div class="progress-metric"><div class="progress-row"><span>Силовые дни</span><b>${info.strengthDays}${info.targetDays?' из '+info.targetDays:' · без плана'}</b></div>${info.targetDays?bar(info.strengthDays,info.targetDays,'План силовых дней'):''}</div><div class="progress-metric"><div class="progress-row"><span>Кардио</span><b>${f1(info.cardioMinutes)}${info.targetCardio?' из '+info.targetCardio:' '} мин${info.targetCardio?'':' · без плана'}</b></div>${info.targetCardio?bar(info.cardioMinutes,info.targetCardio,'План кардио'):''}</div>${info.unknownMixed?`<p class="progress-muted">Смешанных записей без времени кардио: ${info.unknownMixed}. Уточните их в списке ниже.</p>`:''}<p class="progress-muted">Тренировки — по записям. Изменения тела — по замерам.</p><div class="progress-history-row"><details class="progress-workout-history"><summary>Записи за неделю · ${info.count}</summary><p class="progress-muted">Каждое занятие сохраняется отдельно. Два занятия в один день — один силовой день; минуты кардио складываются.</p>${history||'<p class="em">Тренировок за эту неделю пока нет.</p>'}</details><button class="progress-history-action" onclick="ProgressUI.openPlan()" aria-label="Настроить план тренировок">План</button></div></section><button class="pri progress-record" onclick="ProgressUI.openWorkout()">Записать тренировку</button>`;
 }
 function view(){const goal=S.goal;return `<div class="progress-screen"><div class="progress-heading"><h1>Мой прогресс</h1><p class="sub">${goal?`Цель — ${MN[goal.m].toLowerCase()} ${f1(goal.target)} ${GT[goal.type].u}`:'Результат, питание и тренировки'}</p></div>${goalCard()}${foodCard()}${trainingCard()}</div>`}
 function reduced(){return motionChoice===null?!!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches:!motionChoice}
 function motionEnabled(){return !reduced()}
 function setMotion(enabled){motionChoice=!!enabled;try{localStorage.setItem(motionKey,motionChoice?'on':'off')}catch(e){}}
 function toggleMotion(){setMotion(!motionEnabled());render()}
 function enableMotion(button){setMotion(true);button?.closest('.progress-motion-notice')?.remove();if(!state.open)toggleFood()}
 function motionFor(panel){let motion=foodAnimations.get(panel);if(!motion){motion={height:null,content:null,icons:[],version:0,iconVersion:0};foodAnimations.set(panel,motion)}return motion}
 function animateFood(panel,from,opening,withContent){
  const motion=motionFor(panel),content=panel.querySelector('.progress-collapse-content'),token=++motion.version,target=opening?content.scrollHeight:0;
  const opacity=getComputedStyle(content).opacity,transform=getComputedStyle(content).transform;
  motion.height?.cancel();motion.content?.cancel();panel.style.height=opening?'auto':'0px';content.style.opacity=opening?'1':'0';content.style.transform=opening?'translateY(0)':'translateY(6px)';
  if(reduced()||!panel.animate){motion.height=motion.content=null;return}
  motion.height=panel.animate([{height:from+'px'},{height:target+'px'}],foodTiming);
  if(withContent)motion.content=content.animate([{opacity,transform},{opacity:opening?1:0,transform:opening?'translateY(0)':'translateY(6px)'}],foodTiming);
  motion.height.finished.then(()=>{if(token===motion.version){motion.height=null;if(panel.isConnected)panel.style.height=panel.dataset.open==='true'?'auto':'0px'}}).catch(()=>{});
 }
 function animateArrows(button,panel,opening){
  const motion=motionFor(panel),token=++motion.iconVersion,down=button.querySelector('[data-food-down]'),up=button.querySelector('[data-food-up]'),outgoing=opening?down:up,incoming=opening?up:down;
  const fromOut=getComputedStyle(outgoing).opacity,fromIn=getComputedStyle(incoming).opacity;motion.icons.forEach(animation=>animation.cancel());down.style.opacity=opening?'0':'1';up.style.opacity=opening?'1':'0';
  if(reduced()||!outgoing.animate){motion.icons=[];return}
  motion.icons=[outgoing.animate([{opacity:fromOut,offset:0},{opacity:0,offset:.5},{opacity:0,offset:1}],{duration:240,easing:'ease-in-out'}),incoming.animate([{opacity:fromIn,offset:0},{opacity:0,offset:.5},{opacity:1,offset:1}],{duration:240,easing:'ease-in-out'})];
  Promise.allSettled(motion.icons.map(animation=>animation.finished)).then(()=>{if(token===motion.iconVersion)motion.icons=[]});
 }
 function toggleFood(button){
  const panel=document.getElementById('progress-food-panel');button=button||document.querySelector('.progress-toggle');if(!panel||!button)return;
  const from=panel.getBoundingClientRect().height;state.open=!state.open;button.setAttribute('aria-expanded',String(state.open));
  if(!state.open&&panel.contains(document.activeElement))button.focus({preventScroll:true});panel.dataset.open=String(state.open);panel.setAttribute('aria-hidden',String(!state.open));panel.firstElementChild.inert=!state.open;
  animateArrows(button,panel,state.open);animateFood(panel,from,state.open,true);
 }
 function selectDay(day){const panel=document.getElementById('progress-food-panel'),from=panel?.getBoundingClientRect().height||0;const week=weeks(),selected=week.days.find(value=>value.day===day);if(!selected||selected.status==='future')return;state.selected=day;document.querySelectorAll('[data-progress-date]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.progressDate===day)));const target=document.querySelector('.progress-selected-day');if(target){target.innerHTML=dayMarkup(selected);if(state.open&&panel)animateFood(panel,from,true,false)}}
 function shiftWeek(amount){if(![-1,1].includes(amount))return;const next=ProgressData.shift(weeks().start,amount*7);if(!ProgressData.validDate(next)||next>ProgressData.weekStart(today()))return;state.week=next;state.selected=null;render()}
 function openWeeks(){const week=weeks();sheet(`<div class="progress-picker"><div class="progress-row"><h2>Неделя питания</h2><button class="progress-close" onclick="closeSheet()" aria-label="Закрыть выбор недели">×</button></div><div class="progress-week-nav"><button onclick="ProgressUI.shiftWeek(-1);ProgressUI.openWeeks()" aria-label="Предыдущая неделя">‹</button><span aria-live="polite">${range(week.start)}</span><button onclick="ProgressUI.shiftWeek(1);ProgressUI.openWeeks()" aria-label="Следующая неделя" ${week.start>=ProgressData.weekStart(today())?'disabled':''}>›</button></div><details class="progress-rules"><summary>Как определяется результат дня</summary><p>${foodRules}</p></details><button class="pri" onclick="closeSheet()">Готово</button></div>`);const panel=document.querySelector('#sheet .sh');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Неделя питания')}

 function openDiary(day){if(!ProgressData.validDate(day)||day>today())return;DAY=day===today()?null:day;go('today')}

 function openDetails(){const goal=S.goal,st=goal&&gStats();sheet(`<h2>История и настройки</h2>${st?`<h3>${MN[goal.m]}: история замеров</h3>${chartSvg(st,goal)}<button class="pri" onclick="closeSheet();openMeas()">Записать замер</button><button class="ghost" onclick="closeSheet();openGoalEdit()">Изменить старт и цель</button><button class="ghost" onclick="closeSheet();resetGoal()">Выбрать другую цель</button>`:''}<button class="ghost" onclick="closeSheet();go('stats')">Статистика дневника и другие замеры</button><p class="em">Достижение цели считается по замерам. Для веса используем среднее доступных замеров за 7 дней. Питание и тренировки показаны отдельно.</p>`)}
 function context(){
  const food=weeks(),work=training(),g=S.goal,m=g&&GoalProgress.measure(S,g,today());
  return ` Цель: ${g?MN[g.m]+' '+g.target+' '+GT[g.type].u:'не выбрана'}. ${m?'По замерам '+f1(m.value)+' '+GT[g.type].u+', '+f1(m.percent)+'% пути; последний замер '+(m.latestDate||'не внесён')+'. ':''}Питание за ${food.start}–${food.end}: успешных дней ${food.counts.good}, неуспешных ${food.counts.off}, без данных ${food.counts.unknown}. Сегодняшний день ещё не оценивается. ${foodRules} Дни с недобором: ${food.days.filter(day=>day.low).map(day=>day.day+": "+day.status+", исключение "+(day.low.allowed?"применено":"не применено")+", дней с недобором за 7 дней "+day.low.count+", нижний ориентир "+(day.low.floor??"неизвестен")+" ккал, жиры "+day.f+" г (план "+(day.target.f??"неизвестен")+"), причины: "+day.reasons.map(item=>item.code).join(",")).join("; ")||"нет"}. Не называй нижний ориентир медицинским порогом безопасности; по записям нельзя гарантировать полноту дневника. Тренировки: силовых дней ${work.strengthDays} из ${work.targetDays}, кардио ${work.cardioMinutes} из ${work.targetCardio} мин; отдельных записей ${work.count}, смешанных без времени кардио ${work.unknownMixed}. Записанные занятия: ${work.rows.map(row=>row.d+' '+workoutName(row)+' '+row.m+' мин'+(row.parts.cardioMinutes?' (кардио '+row.parts.cardioMinutes+' мин)':'')).join('; ')||'нет'}. Общего процента питания и тренировок нет. Не прибавляй тренировки к проценту тела, не трактуй отсутствие данных как нарушение, не выдумывай причины изменения замеров или точный срок достижения цели. Режим тренера: ${S.coachMode}.`;
 }
 function afterRender(){alignDay();state.day=today();const panel=document.getElementById('progress-food-panel');if(panel)panel.firstElementChild.inert=panel.dataset.open!=='true'}
 function checkDate(){
  if(!PrivateAccess.allowed||!S.profile||document.hidden||!state.day||state.day===today())return false;
  if(document.querySelector('#sheet .ov')||V==='coach'||typeof VOICE!=='undefined'&&VOICE||document.activeElement?.matches('input,textarea,[contenteditable="true"]'))return false;
  if(!state.week||state.week===ProgressData.weekStart(state.day))state.week=ProgressData.weekStart(today());
  if(state.selected===state.day)state.selected=today();render();return true;
 }
 let workoutDraft=null,planDraft=null;
 function mixedWorkout(){return workoutDraft.t.includes('cardio')&&workoutDraft.t.some(type=>type!=='cardio')}
 function workoutChoices(){return [...new Set([...WMINUTES,...(workoutDraft.original?[workoutDraft.original.m]:[])])].sort((a,b)=>a-b)}
 function openWorkout(id){
  const original=id==null?null:(S.wk||[]).find(row=>String(row.id)===String(id));if(id!=null&&!original)return;
  const parts=original&&ProgressData.workoutParts(original),defaultMinutes=WMINUTES.includes(S.wkPlanMinutes)?S.wkPlanMinutes:45;
  workoutDraft={original,id:original?.id||null,d:original?.d||today(),t:parts?.types.length?[...parts.types]:['str'],m:original?.m||defaultMinutes,cardio:parts?.unknown?null:parts?.cardioMinutes||15};
  const d=workoutDraft;
  sheet(`<div class="progress-workout"><div class="progress-row"><h2>${original?'Изменить тренировку':'Тренировка'}</h2><button class="progress-close" onclick="closeSheet()" aria-label="Закрыть тренировку">×</button></div><div class="progress-field"><b>Когда</b><div class="dn"><button onclick="ProgressUI.workoutDay(-1)" aria-label="Предыдущий день тренировки">‹</button><label class="dt"><span id="progress-workout-date-label">${wkDayLabel(d.d)}</span><input id="progress-workout-date" type="date" value="${d.d}" max="${today()}" onchange="ProgressUI.workoutSetDay(this.value)" aria-label="Дата тренировки"></label><button id="progress-workout-next" onclick="ProgressUI.workoutDay(1)" aria-label="Следующий день тренировки" ${d.d===today()?'disabled':''}>›</button></div></div>
   <div class="progress-field"><div class="progress-row"><b>Вид занятия</b><span class="progress-muted">Можно несколько</span></div><div class="wt" role="group" aria-label="Виды занятия">${Object.entries(WK).map(([key,[label]])=>`<button data-workout-type="${key}" class="${d.t.includes(key)?'on':''}" aria-pressed="${d.t.includes(key)}" onclick="ProgressUI.workoutType('${key}')">${label}</button>`).join('')}</div></div>
   <div class="progress-field"><div class="progress-row"><b>Общая длительность</b><b id="progress-workout-duration" aria-live="polite">${wkDurationLabel(d.m)}</b></div><div class="wm" role="group" aria-label="Длительность тренировки">${workoutChoices().map(minutes=>`<button data-workout-minutes="${minutes}" class="${minutes===d.m?'on':''}" aria-pressed="${minutes===d.m}" onclick="ProgressUI.workoutMinutes(${minutes})">${wkDurationLabel(minutes)}</button>`).join('')}</div></div>
   <div class="progress-workout-split" id="progress-workout-split" ${mixedWorkout()?'':'hidden'}><div class="progress-row"><span>Из них кардио</span><div class="progress-stepper"><button onclick="ProgressUI.workoutCardio(-5)" aria-label="Уменьшить кардио на 5 минут">−</button><output id="progress-workout-cardio">${d.cardio===null?'Укажите':f1(d.cardio)+' мин'}</output><button onclick="ProgressUI.workoutCardio(5)" aria-label="Увеличить кардио на 5 минут">+</button></div></div><div class="progress-row"><span>Остальное занятие</span><b id="progress-workout-rest">${d.cardio===null?'—':f1(d.m-d.cardio)+' мин'}</b></div><p class="em">Части складываются в общую длительность и не считаются дважды.</p></div>
   <p class="progress-muted" id="progress-workout-day-info"></p><button class="pri" onclick="ProgressUI.saveWorkout()">Сохранить тренировку</button></div>`);const panel=document.querySelector('#sheet .sh');panel.classList.add('progress-workout-sheet');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label',original?'Изменить тренировку':'Тренировка');updateWorkout();
 }
 function updateWorkout(){
  const d=workoutDraft;if(!d)return;
  const dateInput=document.getElementById('progress-workout-date');if(!dateInput)return;document.getElementById('progress-workout-duration').textContent=wkDurationLabel(d.m);dateInput.value=d.d;document.getElementById('progress-workout-date-label').textContent=wkDayLabel(d.d);document.getElementById('progress-workout-next').disabled=d.d===today();
  document.querySelectorAll('[data-workout-type]').forEach(button=>{const on=d.t.includes(button.dataset.workoutType);button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))});
  document.querySelectorAll('[data-workout-minutes]').forEach(button=>{const on=Number(button.dataset.workoutMinutes)===d.m;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))});
  document.getElementById('progress-workout-split').hidden=!mixedWorkout();document.getElementById('progress-workout-cardio').textContent=d.cardio===null?'Укажите':f1(d.cardio)+' мин';document.getElementById('progress-workout-rest').textContent=d.cardio===null?'—':f1(d.m-d.cardio)+' мин';
  const count=(S.wk||[]).filter(row=>row.d===d.d).length;document.getElementById('progress-workout-day-info').textContent=count?'Уже записано за этот день: '+count+'. Каждое занятие сохраняется отдельно.':'За этот день пока нет тренировок.';
 }
 function workoutType(type){if(!workoutDraft||!['str','abs','cardio'].includes(type))return;const d=workoutDraft;if(d.t.includes(type)){if(d.t.length>1)d.t=d.t.filter(value=>value!==type)}else{d.t.push(type);if(type==='cardio'&&d.cardio!==null)d.cardio=Math.max(1,Math.min(15,d.m-1))}updateWorkout()}
 function workoutMinutes(minutes){if(!workoutDraft||!workoutChoices().includes(minutes))return;workoutDraft.m=minutes;if(workoutDraft.cardio!==null)workoutDraft.cardio=Math.max(1,Math.min(workoutDraft.cardio,minutes-1));updateWorkout()}
 function workoutCardio(amount){if(!workoutDraft||![-5,5].includes(amount))return;const d=workoutDraft;d.cardio=Math.max(1,Math.min(d.m-1,(d.cardio===null?0:d.cardio)+amount));updateWorkout()}
 function workoutSetDay(day){if(!workoutDraft)return;if(ProgressData.validDate(day)&&day<=today())workoutDraft.d=day;updateWorkout()}
 function workoutDay(amount){if(workoutDraft&&[-1,1].includes(amount))workoutSetDay(ProgressData.shift(workoutDraft.d,amount))}
 function saveWorkout(){
  const d=workoutDraft;if(!d||!workoutChoices().includes(d.m)||!ProgressData.validDate(d.d)||d.d>today())return toast('Проверьте дату и длительность тренировки.');
  if(mixedWorkout()&&(!(typeof d.cardio==='number'&&Number.isFinite(d.cardio))||d.cardio<=0||d.cardio>=d.m))return toast('Укажите, сколько минут из общего времени заняло кардио.');
  const entry={...(d.original||{}),id:d.id||Date.now()+Math.random().toString(36).slice(2,6),d:d.d,t:[...d.t],m:d.m,cardioMinutes:d.t.includes('cardio')?(mixedWorkout()?d.cardio:d.m):0},previous=S.wk||[];
  S.wk=d.original?previous.map(row=>String(row.id)===String(d.id)?entry:row):[...previous,entry];
  if(!save()){S.wk=previous;return toast('Не удалось сохранить тренировку. Освободите место на устройстве.')}
  closeSheet();render();toast('Тренировка сохранена: '+wkDayLabel(d.d));
 }
 function deleteWorkout(id){const previous=S.wk;S.wk=(S.wk||[]).filter(row=>String(row.id)!==String(id));if(!save()){S.wk=previous;return toast('Не удалось сохранить изменение.')}render();toast('Тренировка удалена.')}
 function openPlan(){
  const info=training();planDraft={days:info.targetDays,cardio:info.targetCardio,minutes:WMINUTES.includes(S.wkPlanMinutes)?S.wkPlanMinutes:45};
  sheet(`<h2>План тренировок</h2><p class="sub">Личные ориентиры на неделю</p><div class="progress-plan-row"><span>Силовые дни</span><div class="progress-stepper"><button onclick="ProgressUI.planStep('days',-1)" aria-label="Меньше силовых дней">−</button><output id="progress-plan-days">${planDraft.days}</output><button onclick="ProgressUI.planStep('days',1)" aria-label="Больше силовых дней">+</button></div></div><div class="progress-plan-row"><span>Кардио, мин</span><div class="progress-stepper"><button onclick="ProgressUI.planStep('cardio',-15)" aria-label="Меньше минут кардио">−</button><output id="progress-plan-cardio">${planDraft.cardio}</output><button onclick="ProgressUI.planStep('cardio',15)" aria-label="Больше минут кардио">+</button></div></div><p class="em">0 означает, что план для этого вида не задан.</p><h3>Длительность новой тренировки</h3><div class="wm" role="group" aria-label="Длительность по умолчанию">${WMINUTES.map(minutes=>`<button data-plan-minutes="${minutes}" aria-pressed="${minutes===planDraft.minutes}" class="${minutes===planDraft.minutes?'on':''}" onclick="ProgressUI.planMinutes(${minutes})">${wkDurationLabel(minutes)}</button>`).join('')}</div><button class="pri" onclick="ProgressUI.savePlan()">Сохранить план</button>`);
 }
 function planStep(key,amount){if(!planDraft)return;if(key==='days'&&[-1,1].includes(amount))planDraft.days=Math.max(0,Math.min(7,planDraft.days+amount));if(key==='cardio'&&[-15,15].includes(amount))planDraft.cardio=Math.max(0,Math.min(1260,planDraft.cardio+amount));document.getElementById('progress-plan-days').textContent=planDraft.days;document.getElementById('progress-plan-cardio').textContent=planDraft.cardio}
 function planMinutes(minutes){if(!planDraft||!WMINUTES.includes(minutes))return;planDraft.minutes=minutes;document.querySelectorAll('[data-plan-minutes]').forEach(button=>{const on=Number(button.dataset.planMinutes)===minutes;button.classList.toggle('on',on);button.setAttribute('aria-pressed',String(on))})}
 function savePlan(){if(!planDraft)return;const old={wkGoal:S.wkGoal,wkCardioGoal:S.wkCardioGoal,wkPlanMinutes:S.wkPlanMinutes};S.wkGoal=planDraft.days;S.wkCardioGoal=planDraft.cardio;S.wkPlanMinutes=planDraft.minutes;if(!save()){Object.assign(S,old);return toast('Не удалось сохранить план.')}closeSheet();render();toast('План тренировок сохранён.')}
 return {view,toggleFood,selectDay,shiftWeek,openWeeks,openDiary,openDetails,context,afterRender,checkDate,openWorkout,workoutType,workoutMinutes,workoutCardio,workoutSetDay,workoutDay,saveWorkout,deleteWorkout,openPlan,planStep,planMinutes,savePlan,motionEnabled,toggleMotion,enableMotion};
})();
