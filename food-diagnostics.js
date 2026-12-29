// Shared allowlist. Only these fixed labels and bounded numbers can reach a report.
// Do not include prompts, replies, exception messages, URLs or account/request IDs.
globalThis.FoodDiagnostics=(()=>{
 const models=['openai/gpt-oss-20b','openai/gpt-oss-120b','qwen/qwen3.8-27b',
  'gemini-3.5-flash-lite','gemini-3.8-flash','gemini-4-hydrogen'];
 const labels={
  unknown:'причина не указана',ok:'ответ принят',interrupted:'запрос прерван',
  network:'сбой соединения',timeout:'истекло время ожидания',cooldown:'пропущено после предыдущего сбоя',
  unavailable:'сервис недоступен',server:'ошибка сервера',not_configured:'модель не подключена',
  rate:'лимит запросов',quota:'дневной лимит',ai_access:'ошибка доступа',ai_model:'модель недоступна',
  ai_request:'запрос отклонён',ai_billing:'ограничение оплаты',ai_blocked:'ответ заблокирован',
  schema_complex:'слишком сложная схема ответа',schema_invalid:'ошибка схемы ответа',
  key_invalid:'ключ отклонён',invalid_argument:'неверный параметр',input_limit:'слишком большой запрос',
  invalid_response:'ответ не прошёл проверку',empty:'нет ответа модели',truncated:'достигнут предел длины ответа',
  finish:'ответ не завершён',json:'не удалось прочитать JSON',shape:'неверная структура ответа',
  actions:'нет списка действий',action:'неверное действие',food_id:'неверный идентификатор блюда',
  label:'неверный формат этикетки',number:'некорректное число',grams:'неверный вес',name:'нет названия',
  missing_kcal:'нет калорийности',missing_protein:'нет данных о белках',
  missing_fat:'нет данных о жирах',missing_carbs:'нет данных об углеводах',
  target:'не найдена нужная запись',edit:'изменения не указаны',empty_reply:'нет действий и пояснения',
  zero:'все КБЖУ нулевые',nutrition:'проверка КБЖУ не пройдена',totals:'итог расходится с КБЖУ на 100 г',
  recipe:'состав не совпал',pieces:'не совпало количество',unit_weight:'не совпал вес единицы',
  weight:'не совпал вес порции',reply_portion:'в пояснении другая порция',product:'не совпал продукт',
  bad_image:'ошибка чтения фото',too_big:'слишком большое фото',save_failed:'ошибка сохранения',
  access:'нет доступа к приложению',internal:'внутренняя ошибка'
 };
 const reason=value=>typeof value==='string'&&Object.hasOwn(labels,value)?value:'unknown';
 const status=n=>Number.isInteger(n)&&n>=100&&n<=599?n:0;
 const duration=n=>Number.isFinite(n)?Math.min(120000,Math.max(0,Math.round(n))):0;
 const clean=row=>({
  provider:['Groq','Gemini'].includes(row?.provider)?row.provider:'AI',
  model:models.includes(row?.model)?row.model:'',http:status(row?.http),ms:duration(row?.ms),reason:reason(row?.reason)
 });
 function failure(error){
  if(error?.name==='AbortError')return 'timeout';
  if(error?.name==='SyntaxError')return 'json';
  if(error?.name==='TypeError'&&!error?.kind)return 'network';
  if([401,403].includes(error?.status))return 'access';
  return reason(error?.issue||error?.kind);
 }
 function session(photo){
  const at=new Date().toISOString(),attempts=[];
  let current;
  return {
   start(){current={start:Date.now(),rows:[],http:0};attempts.push(current)},
   receive(http,rows){
    current.http=status(http);
    if(Array.isArray(rows))current.rows=rows.slice(0,8).map(clean);
   },
   failed(error){
    if(!current)return;
    current.reason=failure(error);current.ms=duration(Date.now()-current.start);
   },
   report(error){
    const lines=['КалорИИ · диагностика 1 · '+(photo?'фото':'текст'),at];
    for(const [i,a] of attempts.entries()){
     lines.push('Попытка '+(i+1)+(a.http?' · сервер HTTP '+a.http:'')+' · '+(a.ms??duration(Date.now()-a.start))+' мс');
     for(const row of a.rows){
      lines.push([row.provider,row.model,row.http?'HTTP '+row.http:'',row.ms+' мс',labels[row.reason]].filter(Boolean).join(' · '));
     }
     if(a.reason)lines.push((a.http===200?'Проверка в приложении':'Результат')+' · '+labels[a.reason]);
    }
    const code=failure(error);
    if(attempts.at(-1)?.reason!==code)lines.push('Приложение · '+labels[code]);
    return lines.join('\n');
   }
  };
 }
 return {clean,session};
})();
