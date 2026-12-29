import {rejection} from './diagnostics.js';
import {foodText,coachText} from './ai-errors.js';
import {fastPhotoInstruction} from './food.js';
// Keys stay in Worker secrets. Provider selection never changes diary data.
const cooling=new Map();
const hasImage=body=>(body.contents||[]).some(t=>(t.parts||[]).some(p=>p.inlineData?.mimeType?.startsWith('image/')));
export function groqMessages(body,mode){
 const photo=(mode==='dish'||mode==='photo')&&hasImage(body);
 const system=photo?fastPhotoInstruction:body.systemInstruction?.parts?.map(p=>p.text||'').join('\n')||'';
 const messages=[{role:'system',content:system+'\nВерни только корректный JSON без Markdown.'}];
 for(const turn of body.contents||[]){
  const content=(turn.parts||[]).flatMap(part=>part.text?[{type:'text',text:part.text}]:part.inlineData?.mimeType?.startsWith('image/')?[{type:'image_url',image_url:{url:`data:${part.inlineData.mimeType};base64,${part.inlineData.data}`}}]:[]);
  messages.push({role:turn.role==='model'?'assistant':'user',content:content.every(p=>p.type==='text')?content.map(p=>p.text).join('\n'):content});
 }
 return messages;
}
export function textModel(body){
 const text=(body.contents?.at(-1)?.parts||[]).map(p=>p.text||'').join('\n').split('ТЕКУЩЕЕ СООБЩЕНИЕ: ').at(-1);
 return text.length>400||/(?:исправ|пересчитай|вместо|не .* а |половин|треть)/i.test(text)?'openai/gpt-oss-120b':'openai/gpt-oss-20b';
}
export async function groqContent(env,body,mode,signal,query,trace){
 const image=hasImage(body);
 // Current image models on Groq are preview; enable only after an explicit
 // account/model check. Text reserve uses a production model by default.
 const model=image?env.GROQ_VISION_MODEL:textModel(body);
 const done=trace?.begin('Groq',model);
 if(!env.GROQ_API_KEY||!model||mode==='transcribe'){done?.('not_configured');return null}
 if((cooling.get(model)||0)>Date.now()){done?.('cooldown');return null}
 let http=0;
 try{
  const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+env.GROQ_API_KEY},signal,body:JSON.stringify({model,messages:groqMessages(body,mode),response_format:{type:'json_object'},max_completion_tokens:2200,reasoning_effort:image?'none':'low',temperature:0})});
  http=response.status;
  if(!response.ok){
   if(done)done(rejection(http,http===400?await response.json().catch(()=>null):null),http);
   if([401,403,404,429].includes(response.status)||response.status>=500){const retry=Number(response.headers.get('Retry-After'));cooling.set(model,Date.now()+Math.min(3600,Math.max(response.status===429?60:300,retry||0))*1000)}return null}
  const result=await response.json(),choice=result.choices?.[0],text=choice?.message?.content;
  if(choice?.finish_reason&&choice.finish_reason!=='stop'){
   done?.(choice.finish_reason==='length'?'truncated':choice.finish_reason==='content_filter'?'ai_blocked':'finish',http);return null;
  }
  const data={candidates:[{content:{parts:[{text}]},finishReason:'STOP'}]};
  if(mode==='dish'||mode==='photo')foodText(data,query);else coachText(data);
  done?.('ok',http);
  return Response.json(data);
 }catch(error){
  done?.(error?.issue||(signal?.aborted?'interrupted':!http?'network':error instanceof SyntaxError?'json':'internal'),http);
  return null;
 }
}
// Text starts on Groq; photos start on Gemini. A delayed independent reserve
// covers slow/failing calls without doubling every healthy request.
export async function withReserve(env,body,mode,primary,query,trace){
 if(!env.GROQ_API_KEY||mode==='transcribe'){
  if(!env.GROQ_API_KEY)trace?.begin('Groq','')('not_configured');
  return primary();
 }
 const abort=new AbortController(),mainAbort=new AbortController();let start,timer,deadline,settled=false,mainDone=false,reserveDone=false,mainResult,reserveResult;
 return new Promise(resolve=>{
  const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);clearTimeout(deadline);abort.abort();mainAbort.abort();resolve(value)};
  const photo=hasImage(body),failure=()=>Response.json({error:{code:'unavailable'}},{status:503});
  const gemini=signal=>Promise.resolve().then(()=>primary(signal)).catch(failure);
  const reserve=()=>{if(start||settled)return;start=true;
   if(photo)deadline=setTimeout(()=>{abort.abort();reserveDone=true;if(mainDone)finish(mainResult)},7000);
   (photo?groqContent(env,body,mode,abort.signal,query,trace):gemini(abort.signal)).then(value=>{reserveDone=true;reserveResult=value;if(value?.ok)finish(value);else if(mainDone)finish(photo?mainResult||failure():reserveResult||mainResult||failure())});
  };
  timer=setTimeout(reserve,1500);
  if(!photo)deadline=setTimeout(()=>{mainAbort.abort();mainDone=true;mainResult=failure();reserve();if(reserveDone)finish(reserveResult||mainResult)},7000);
  (photo?gemini(mainAbort.signal):groqContent(env,body,mode,mainAbort.signal,query,trace)).then(value=>{mainDone=true;mainResult=value||failure();if(value?.ok)finish(value);else{reserve();if(reserveDone)finish(photo?mainResult:reserveResult||mainResult)}});
 });
}
