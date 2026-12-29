// Shared by the diary and the Worker. Never use previous portions as evidence
// for the ingredients, quantity or weight of the current meal.
globalThis.FoodCheck=(()=>{
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/ё/g,'е')
  .replace(/(\d),(?=\d)/g,'$1.').replace(/\.(?!\d)|[^\p{L}\p{N}%.]+/gu,' ').replace(/\s*%/g,'%').replace(/\s+/g,' ').trim();
 const numbers={один:1,одна:1,одно:1,одну:1,два:2,две:2,три:3,четыре:4,пять:5,шесть:6,семь:7,восемь:8,девять:9,десять:10};
 const numeric=s=>norm(s).split(' ').map(w=>Object.hasOwn(numbers,w)?numbers[w]:w).join(' ');
 const grams=/(?:^| )(\d+(?:\.\d+)?)\s*(кг|грамм[а-я]*|гр|г|g)(?= |$)/g;
 const egg=/(?:^| )(?:яйц[оауе]|яиц|яйцами|яичниц[а-я]*|глазунь[а-я]*)(?= |$)/;
 const splitEgg=/(?:^| )(?:желток|желтк[а-я]*|белок|белк[а-я]*|белков[а-я]*)(?= |$)/;
 const pieceUnit=/(?:^| )\d+\s*шт(?:ук[аи]?)?(?= |$)/;
 const pieceName=/(?:^| )(?:банан[а-я]*|котлет[а-я]*|сырник[а-я]*|яблок[а-я]*|блин(?:а|ов|ы)?|пельмен[а-я]*|печень[а-я]*|вафл[а-я]*|бутерброд[а-я]*|булоч[а-я]*)(?= |$)/;
 const correction=/^(?:исправ|измени|поменя|поправ|замени|пересчитай|нет |вместо |на самом деле|это не )/;
 function target(text){
  // A final restatement can quote the wrong recipe earlier in the same message.
  const value=String(text||'').trim();
  if(!correction.test(norm(value)))return value;
  return value.match(/(?:[.!?]\s*|^)(?:просто|на самом деле|правильно)\s+([^.!?]+)[.!?]*$/iu)?.[1]||value;
 }
 function portion(text){
  const s=numeric(text),weights=[...s.matchAll(grams)];
  const other=s.replace(grams,' ').replace(/\d+(?:\.\d+)?%/g,' ').trim();
  const counts=[...other.matchAll(/(?:^| )(\d+)(?= |шт|$)/g)];
  const count=counts.length===1&&(pieceUnit.test(other)||pieceName.test(other)||egg.test(other))?+counts[0][1]:0;
  const partial=/(?:половин|треть|четверт|% от |на 100|на сто|в упаковке|по \d+ мл|ккал|кбжу|съел[аи]? \d+%)/.test(s);
  const each=/(?:^| )по \d|на штуку|кажд[а-я]* /.test(s);
  const unit=weights.length===1&&!partial?+weights[0][1]*(weights[0][2]==='кг'?1000:1):0;
  return {count:partial?0:count,weight:(!counts.length||count)&&(!each||count)?unit*(each?count:1):0};
 }
 // Conservative key for reusing a saved recipe. Unknown variations can always
 // use the fresh estimate. Keep qualifiers, negation, brand and fat percentage.
 function recipe(text){
  let s=numeric(text).replace(grams,' ').replace(/(?:^| )\d+\s*шт(?:ук[аи]?)?(?= |$)/g,' ');
  if(!splitEgg.test(s)&&(egg.test(s)||pieceName.test(s)))s=s.replace(/(?:^| )\d+(?= |$)/g,' ');
  s=s.replace(/(?:^| )(?:молочн[а-я]*|(?:на|с) молок[а-я]+)(?= |$)/g,' молоко')
   .replace(/(?:^| )овсян[а-я]*(?= |$)/g,' овсянка');
  if(s.includes('овсянка'))s=s.replace(/(?:^| )каш[а-я]+(?= |$)/g,' ');
  return s.split(' ').filter(w=>w&&!/^(?:я|съел[аи]?|ел[аи]?|добавь|запиши|сегодня|примерно|около|просто)$/.test(w))
   .map(w=>/^яйц|^яиц$/.test(w)?'яйцо':w.length>5?w.replace(/(?:ыми|ого|ому|ый|ые|ая|ое|ой|ую|ых|ым|ами|ов|а|ы|у)$/,''):w).sort().join(' ');
 }
 function sameRecipe(a,b){
  const key=recipe(a);
  return !!key&&key===recipe(b);
 }
 function changedExtras(source,name,saved){
  // Catch a plain dish being replaced with a more specific saved variant
  // (or the reverse), while letting the model handle unfamiliar recipes.
  const split=s=>numeric(s).split(/ (?:с|со|без) /);
  const [a,...left]=split(source),[b,...right]=split(name);
  if(!left.length&&!right.length||!sameRecipe(a,b)||sameRecipe(source,name))return false;
  if(splitEgg.test(source)&&splitEgg.test(name)){
   const splitCounts=s=>[...s.matchAll(/(\d+) (с|без)(?= |$)/g)].map(m=>m[2]+m[1]).sort().join();
   return !!splitCounts(source)&&splitCounts(source)!==splitCounts(name);
  }
  // Fresh estimates can fill in unspecified details. A specific saved
  // variation or an explicit exclusion in this message needs stronger evidence.
  return / без /.test(source)!==/ без /.test(name)||saved.some(d=>sameRecipe(d.n,name));
 }
 function fragment(query,a,single){
  if(single)return target(query);
  const literal=norm(a.inputText);
  return literal&&(' '+norm(query)+' ').includes(' '+literal+' ')?a.inputText:'';
 }
 function alignWeight(query,actions){
  // A single explicit portion can be rescaled exactly from per-100 g values.
  // Never reinterpret totals, multiple foods, edits or a fraction this way.
  if(actions.length!==1||typeof Nutrition==='undefined')return false;
  const a=actions[0];
  if(a.op!=='add'||a.count!=null||a.unitGrams!=null||a.label||
     !['kcal100','protein100','fat100','carbs100'].every(k=>a[k]!=null)||
     ['kcal','protein','fat','carbs'].some(k=>a[k]!=null))return false;
  const parsed=Nutrition.parse(query);
  if(!parsed||parsed.g===+a.grams||parsed.g!==portion(query).weight)return false;
  a.grams=parsed.g;
  return true;
 }
 function plainEgg(s){
  return egg.test(s)&&s.split(' ').every(w=>egg.test(w)||/^(?:\d+|я|съел[аи]?|ел[аи]?|добавь|запиши|исправь|как|просто|на|всего|шт|штук[аи]?|курин[а-я]*|цел[а-я]*|обычн[а-я]*|(?:об)?жарен[а-я]*|(?:от)?варен[а-я]*)$/.test(w));
 }
 function issue(query,actions,reply='',existing=[],photo=false,saved=[]){
  if(!actions.length)return '';
  const single=actions.length===1,goal=target(query),s=numeric(goal);
  const simpleEgg=plainEgg(s)&&portion(goal).count;
  if(simpleEgg&&(!single||actions[0].op==='delete'))return 'pieces';
  if(existing.length===1&&correction.test(norm(query))&&actions.every(a=>a.op==='add'))return 'target';
  for(const a of actions){
   if(a.op==='delete')continue;
   const base=existing.find(e=>e.id===a.id);
   const name=numeric(a.name||a.n||base?.n),text=fragment(query,a,single),source=numeric(text);
   const g=Number(a.grams??a.g??base?.g),q=portion(text);
   if(!photo&&a.op==='add'&&changedExtras(source,name,saved))return 'recipe';
   if(base&&a.op==='edit'&&a.name&&!sameRecipe(base.n,a.name)&&
     !['kcal100','protein100','fat100','carbs100'].every(k=>a[k]!=null))return 'nutrition';
   if(a.count!=null&&(!Number.isInteger(a.count)||a.count<=0||q.count&&a.count!==q.count))return 'pieces';
   if(a.unitGrams!=null&&(!(Number(a.unitGrams)>0)||!(a.count||q.count)||!g||Math.abs(g-(a.count||q.count)*a.unitGrams)>1))return 'unit_weight';
   if(simpleEgg&&!photo&&(!a.count||!a.unitGrams))return 'pieces';
   if(q.count&&name){
    const named=portion(name).count;
    if(named&&named!==q.count)return 'pieces';
   }
   if(egg.test(source)&&!splitEgg.test(source)&&name&&!/(?:вместо |не яй|не яиц)/.test(source)){
    if(splitEgg.test(name)||simpleEgg&&(!egg.test(name)||/ (?:с|со|без) /.test(name)))return 'recipe';
    if(/жарен/.test(source)&&!/(?:жарен|яичниц|глазунь)/.test(name)&&!source.includes('не жарен'))return 'recipe';
    if(simpleEgg&&/варен/.test(source)&&!/варен/.test(name))return 'recipe';
    if(simpleEgg&&a.op==='edit'&&base&&splitEgg.test(norm(base.n))&&!(a.name&&a.grams))return 'recipe';
   }
   if(!photo&&g&&q.weight&&Math.round(q.weight)!==Math.round(g))return 'weight';
   // Check an explicit portion in the acknowledgement, not label data or BJU.
   if(single&&g&&!photo&&/добав|запис|внес|исправ|порци/.test(norm(reply))&&!/на 100|белк|жир|углевод/.test(norm(reply))){
    const stated=portion(reply);
    if(stated.weight&&Math.abs(stated.weight-g)>1||stated.count&&q.count&&stated.count!==q.count)return 'reply_portion';
   }
  }
  return '';
 }
 const consistent=(...args)=>!issue(...args);
 return {target,portion,sameRecipe,fragment,alignWeight,consistent,issue};
})();
