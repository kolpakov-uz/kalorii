// Local, conservative weight-basis resolution. No network calls or user-text logs.
globalThis.FoodWeight=(()=>{
 const groups={rice:'рис',pasta:'макароны',buckwheat:'гречка',oats:'овсяные хлопья',millet:'пшено',bulgur:'булгур',couscous:'кускус',barley:'перловка',lentils:'чечевица',chickpeas:'нут',kidney:'красная фасоль',peas:'колотый горох',chicken:'куриное филе'};
 const methodLabels={raw:'сырой вес',boiled:'варёное',baked:'запечённое',braised:'тушёное',fried:'жареное',steamed:'на пару'};
 const reference=()=>typeof FoodWeightSeed==='undefined'?[]:FoodWeightSeed;
 const norm=s=>Nutrition.norm(s),word=(s,re)=>s.split(' ').some(w=>re.test(w));
 const simpleReady=/(?:^| )(?:йогурт\p{L}*|творог\p{L}*|сыр(?:а|у|ом|е|ы|ов)?|сырник\p{L}*|хлеб\p{L}*|печень\p{L}*|плов\p{L}*|ризотто|болоньезе|суп\p{L}*|салат\p{L}*|котлет\p{L}*|запеканк\p{L}*|пюре|пудинг\p{L}*|мук[аиуе]|блин\p{L}*|овсяноблин\p{L}*|лапша быстрого приготовления)(?= |$)/u;
 function classify(name){
  const s=norm(name);if(simpleReady.test(s.replace(/в сыром виде/g,'')))return null;
  let group='';
  if(word(s,/^рис(?:а|у|ом|е)?$/))group='rice';
  else if(word(s,/^(?:макарон\p{L}*|спагетти|паста|пасты|пасту|пенне|фузилли|вермишель|вермишели)$/u))group='pasta';
  else if(word(s,/^(?:гречк\p{L}*|гречих\p{L}*|гречнев\p{L}*)$/u))group='buckwheat';
  else if(word(s,/^(?:овсянк\p{L}*|овсян\p{L}*|геркулес\p{L}*)$/u))group='oats';
  else if(word(s,/^(?:пшено|пшена|пшенную|пшенная|пшенной)$/))group='millet';
  else if(word(s,/^булгур\p{L}*$/u))group='bulgur';
  else if(word(s,/^(?:кускус|кус-кус)\p{L}*$/u)||s.includes('кус кус'))group='couscous';
  else if(word(s,/^перлов\p{L}*$/u))group='barley';
  else if(word(s,/^чечевиц\p{L}*$/u))group='lentils';
  else if(word(s,/^нут(?:а|у|ом|е)?$/))group='chickpeas';
  else if(word(s,/^фасол\p{L}*$/u))group='kidney';
  else if(word(s,/^горох\p{L}*$/u))group='peas';
  else if(word(s,/^(?:картофел\p{L}*|картошк\p{L}*)$/u))group='potato';
  else if(word(s,/^(?:курин\p{L}*|куриц\p{L}*)$/u)&&word(s,/^(?:грудк\p{L}*|филе)$/u))group='chicken';
  if(!group)return null;
  const variant=group==='rice'?(word(s,/^(?:бур\p{L}*|коричнев\p{L}*)$/u)?'brown':'white'):group==='pasta'?(word(s,/^цельнозернов\p{L}*$/u)?'whole':'wheat'):{chicken:'breast',kidney:'red',peas:'split',potato:'peeled'}[group]||'plain';
  return {group,variant};
 }
 // Remove negated phrases before reading positive states. A negation is never a
 // confirmation of its opposite ("не сухой" does not mean "варёный").
 function stateOf(text){
  let s=norm(text),excluded=[];const found=[];
  const take=(pattern,basis,method)=>{s=s.replace(pattern,(all,negative)=>{if(negative)excluded.push(method);else found.push({basis,method});return ' '})};
  take(/(?:^| )(не )?(?:вес )?(?:до (?:варки|приготовления)|в сыром виде)(?= |$)/g,'raw','raw');
  take(/(?:^| )(не )?(?:вес )?после (?:варки|приготовления)(?= |$)/g,'cooked','cooked');
  take(/(?:^| )(не )?(?:на пару)(?= |$)/g,'cooked','steamed');
  take(/(?:^| )(не )?(?:в духовке|из духовки|на гриле)(?= |$)/g,'cooked','baked');
  take(/(?:^| )(не )?(?:на сковороде)(?= |$)/g,'cooked','fried');
  const forms={raw:/^(?:сыр|сух)(?:ой|ая|ое|ые|ие|ого|ую|ом|ым|ими|ими|ых|их|ей|ую|ою)$/,boiled:/^(?:варен|варенн|отварн|отваренн)(?:ый|ая|ое|ые|ого|ую|ом|ым|ых|ой|ых|ыми)$/,baked:/^(?:запеченн(?:ый|ая|ое|ые|ого|ую|ом|ым|ых|ой)|запечен|гриль)$/,braised:/^(?:тушен|тушенн)(?:ый|ая|ое|ые|ого|ую|ом|ым|ых|ой)$/,fried:/^(?:жарен|жаренн|обжаренн)(?:ый|ая|ое|ые|ого|ую|ом|ым|ых|ой)$/,cooked:/^готов(?:ый|ая|ое|ые|ого|ую|ом|ым|ых|ой)$/};
  const tokens=s.split(' ').filter(Boolean);
  for(let i=0;i<tokens.length;i++)for(const [method,re] of Object.entries(forms)){
   const w=tokens[i],negative=tokens[i-1]==='не'||w.startsWith('не')&&re.test(w.slice(2));
   if(re.test(w)||negative&&re.test(w.slice(2))){if(negative)excluded.push(method);else found.push({basis:method==='raw'?'raw':'cooked',method})}
  }
  // Plain "каша на воде" explicitly describes a cooked food.
  if(!found.length&&!excluded.length&&word(s,/^каш[аиуе]$/))found.push({basis:'cooked',method:'cooked'});
  const positive=found.filter(x=>!excluded.includes(x.method)&&!(x.basis==='cooked'&&excluded.includes('cooked')));
  const conflict=new Set(positive.map(x=>x.basis)).size>1||new Set(positive.filter(x=>x.method!=='cooked').map(x=>x.method)).size>1;
  return {basis:conflict?'':positive[0]?.basis||'',method:conflict?'':positive.find(x=>x.method!=='cooked')?.method||positive[0]?.method||'',excluded,conflict};
 }
 function db(state){const n=Nutrition.store(state);if(!n.weightHabits||typeof n.weightHabits!=='object')n.weightHabits={};return n.weightHabits}
 function habit(state,group){const h=state.nutrition?.weightHabits?.[group];return h&&['raw','cooked'].includes(h.basis)&&Array.isArray(h.confirmations)&&h.confirmations.length>=1&&h.confirmations.length<=5&&h.confirmations.every(id=>typeof id==='string'&&/^[a-zA-Z0-9_.-]{1,100}$/.test(id))?h:null}
 function count(state,group){const h=habit(state,group);return h?new Set(h.confirmations).size:0}
 function options(q,basis){
  if(q.group==='chicken')return basis==='cooked'?[['baked','Запечённое'],['braised','Тушёное']]:[['raw','Сырой вес'],['cooked','Готовый вес']];
  return [['raw','До варки'],['boiled','После варки']];
 }
 function prompt(q){return q.group==='chicken'?(q.stage==='method'?'Как приготовлено куриное филе?':'Указан сырой или готовый вес?'):'Взвесили до варки или после?'}
 function inspect(text){
  const product=Nutrition.parse(text);if(!product)return null;
  const match=classify(product.n);if(!match)return null;
  const s=norm(product.n),state=stateOf(s);
  // Only explicit generic names/known varieties. Unrecognised brand, recipe or
  // variety qualifiers must not be silently replaced by a generic USDA row.
  const common=/^(?:на|воде|вес|до|после|варки|приготовления|в|сыром|виде|духовке|духовки|гриле|из|пару|сковороде|не|а|сыр\p{L}*|сух\p{L}*|варен\p{L}*|отвар\p{L}*|запечен\p{L}*|тушен\p{L}*|жарен\p{L}*|обжарен\p{L}*|готов\p{L}*|неготов\p{L}*|неварен\p{L}*|несух\p{L}*|несыр\p{L}*|гриль)$/u;
  const names={rice:/^(?:рис(?:а|у|ом|е)?|бел\p{L}*|длиннозерн\p{L}*|бур\p{L}*|коричнев\p{L}*)$/u,pasta:/^(?:макарон\p{L}*|спагетти|паста|пасты|пасту|пенне|фузилли|вермишель|вермишели|тверд\p{L}*|сорт\p{L}*|пшениц\p{L}*|цельнозернов\p{L}*)$/u,buckwheat:/^(?:гречк\p{L}*|гречих\p{L}*|гречнев\p{L}*|круп\p{L}*)$/u,oats:/^(?:овсян\p{L}*|геркулес\p{L}*|хлопь\p{L}*|каш[аиуе])$/u,millet:/^(?:пшено|пшена|пшенн\p{L}*|круп\p{L}*|каш[аиуе])$/u,bulgur:/^булгур\p{L}*$/u,couscous:/^(?:кускус\p{L}*|кус)$/u,barley:/^(?:перлов\p{L}*|круп\p{L}*)$/u,lentils:/^чечевиц\p{L}*$/u,chickpeas:/^нут(?:а|у|ом|е)?$/,kidney:/^(?:фасол\p{L}*|красн\p{L}*)$/u,peas:/^(?:горох\p{L}*|колот\p{L}*)$/u,potato:/^(?:картофел\p{L}*|картошк\p{L}*|без|кожуры)$/u,chicken:/^(?:курин\p{L}*|куриц\p{L}*|грудк\p{L}*|филе|без|кожи)$/u};
  const unsupported=s.split(' ').some(w=>!common.test(w)&&!names[match.group].test(w))||match.group==='kidney'&&!word(s,/^красн\p{L}*$/u)||match.group==='peas'&&!word(s,/^колот\p{L}*$/u)||match.group==='rice'&&word(s,/^бел\p{L}*$/u)&&match.variant==='brown';
  return {...product,...match,...state,unsupported};
 }
 function resolve(state,q,method,source){
  const row=reference().find(r=>r.group===q.group&&r.variant===q.variant&&r.method===method);
  if(!row)return null;
  const manual=Nutrition.lookup(state,`${row.n} ${q.g} г`);
  return {...row,...(manual?.origin==='manual'?manual:{}),g:q.g,origin:manual?.origin==='manual'?'manual':'usda',source:'USDA FoodData Central',ref:String(row.fdcId),weightBasis:{group:q.group,variant:q.variant,basis:row.basis,method:row.method,source}};
 }
 function prepare(state,text,query){
  const q=query||inspect(text);if(!q)return {handled:false,text};
  if(q.unsupported)return {handled:true,text,blocked:'Для этой разновидности нет проверенной пары значений. Уточните продукт или укажите КБЖУ с упаковки — подставлять другой продукт не буду.'};
  if(q.group==='potato')return q.basis==='raw'&&!q.conflict?{handled:false,text}:{handled:true,text,blocked:'Для картофеля пара сырого и готового продукта одного вида не подтверждена. Укажите сырой очищенный продукт или КБЖУ готового с упаковки — подставлять другую разновидность не буду.'};
  if(!reference().some(r=>r.group===q.group&&r.variant===q.variant))return {handled:true,text,blocked:'Справочник продукта не загрузился. Сохраните текст и перезагрузите приложение — подставлять непроверенные значения не буду.'};
  let {basis,method}=q,source='explicit';
  const h=habit(state,q.group);
  if(!basis&&!q.excluded.length&&!q.conflict&&count(state,q.group)>=5){basis=h.basis;method=basis==='raw'?'raw':q.group==='chicken'?'cooked':'boiled';source='habit'}
  if(!basis)return {handled:true,text,choice:{...q,stage:'basis',count:count(state,q.group),options:options(q)}};
  if(q.group!=='chicken'&&method==='cooked')method='boiled';
  if(q.excluded.includes(method)||basis==='cooked'&&q.excluded.includes('cooked'))return {handled:true,text,blocked:'Уточнение исключает этот способ приготовления. Укажите точный способ или КБЖУ с упаковки — подменять состояние не буду.'};
  if(q.group==='chicken'&&method==='cooked')return {handled:true,text,choice:{...q,basis,stage:'method',count:count(state,q.group),options:options(q,'cooked')}};
  const row=resolve(state,q,method,source);
  if(!row)return {handled:true,text,blocked:'Для этого способа приготовления нет проверенных значений. Укажите КБЖУ с упаковки или уточните способ приготовления.'};
  return {handled:true,text,row,context:row.weightBasis};
 }
 function choose(text,method){const q=inspect(text),base=q&&reference().find(r=>r.group===q.group&&r.variant===q.variant);return (base?base.n.split(' — ')[0]+' '+q.g+' г':text)+' ('+({raw:'вес до приготовления',boiled:'вес после варки',cooked:'готовый вес',baked:'запечённое',braised:'тушёное'}[method]||method)+')'}
 // This shortcut accepts only a complete list of independently weighed,
 // supported products. Everything else goes to the semantic AI parser.
 function batch(state,text){
  const parts=text.split(/,\s*(?:и\s+)?|;\s*|\n+|\s+и\s+/iu).map(x=>x.trim()).filter(Boolean);
  if(parts.length<2||parts.length>8)return {handled:false,text};
  const items=parts.map(part=>({text:part,...prepare(state,part)}));
  if(items.some(x=>!x.handled))return {handled:false,text};
  return {handled:true,text,items};
 }
 // AI extracts names and amounts; only a literal, matching user fragment can
 // confirm a weight habit. A model-added "boiled" never counts as confirmation.
 function actions(state,text,source){
  const items=source.map(action=>{
   if(action.op!=='add'||action.label)return {action};
   const q=inspect(`${action.name} ${action.grams} г`);
   if(!q||q.unsupported||q.group==='potato')return {action};
   const candidates=[action.inputText,text,...text.split(/,\s*(?:и\s+)?|;\s*|\n+|\s+и\s+/iu)].filter(x=>typeof x==='string'&&x.trim()&&norm(text).includes(norm(x)));
   const literal=candidates.map(fragment=>({fragment,q:inspect(fragment)})).find(({fragment,q:x})=>x&&(!x.unsupported||fragment===action.inputText)&&x.group===q.group&&x.g===Number(action.grams))?.q;
   if(literal?.unsupported)return {action:{...action,name:literal.n}};
   const explicit=literal;
   const overall=stateOf(text);
   const query=explicit||{...q,basis:'',method:'',excluded:[],conflict:!!(overall.basis||overall.conflict||overall.excluded.length)};
   return {action,text:`${action.name} ${action.grams} г`,...prepare(state,text,query)};
  });
  return {handled:true,text,items};
 }
 function select(state,item,method){
  if(!item.choice?.options.some(([id])=>id===method))return false;
  if(method==='cooked'){item.choice={...item.choice,stage:'method',options:options(item.choice,'cooked')};return true}
  const row=resolve(state,item.choice,method,'choice');if(!row)return false;
  item.row=row;delete item.choice;return true;
 }
 function confirm(state,entry){
  const b=entry.weightBasis;if(!b||b.source==='habit'||!groups[b.group]||!entry.id)return;
  const habits=db(state),old=habit(state,b.group),same=old?.basis===b.basis;
  const confirmations=same?[...new Set(old.confirmations)]:[];
  if(!confirmations.includes(entry.id))confirmations.push(entry.id);
  habits[b.group]={basis:b.basis,confirmations:confirmations.slice(-5)};
 }
 function label(b){return b?.group==='chicken'?`${b.basis==='raw'?'Сырой':'Готовый'} вес${b.basis==='cooked'?' · '+methodLabels[b.method]:''}`:b?.basis==='raw'?'До варки':'После варки'}
 function change(state,entry,method){
  const b=entry?.weightBasis;if(!b)return false;
  const row=resolve(state,{...b,g:entry.g},method,'choice');if(!row)return false;
  entry.n=row.n;entry.per100={k:row.k,p:row.p,f:row.f,c:row.c};
  for(const field of ['k','p','f','c'])entry[field]=Math.round(row[field]*entry.g/100);
  entry.nutritionOrigin=row.origin;entry.nutritionCached=true;entry.weightBasis=row.weightBasis;delete entry.dishId;confirm(state,entry);return true;
 }
 return {groups,classify,stateOf,inspect,prepare,batch,actions,select,choose,resolve,confirm,count,habit,label,change,options,prompt};
})();
