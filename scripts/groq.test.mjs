import test from 'node:test';
import assert from 'node:assert/strict';
import {groqContent,groqMessages,withReserve,textModel} from '../worker/groq.js';
import {foodRequest,compactFoodInstruction} from '../worker/food.js';
const env={GROQ_API_KEY:'synthetic-only',GROQ_VISION_MODEL:'fixture-vision'};
const food={actions:[{op:'add',name:'Банан',grams:100,kcal100:97,protein100:.74,fat100:.29,carbs100:23}],reply:'Приблизительная пищевая ценность'};
const body=()=>foodRequest({text:'Банан 100 г'}),photo=()=>foodRequest({mode:'photo',image:'aW1n',text:'425 г на всей тарелке'});
const good=()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(food)}}]});
const gemini=()=>Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(food)}]}}]});
test('healthy text uses Groq first without starting Gemini or leaking its key',async()=>{
 const original=fetch;let request,calls=0;globalThis.fetch=async(_,options)=>{request=JSON.parse(options.body);return good()};
 try{assert.equal((await withReserve(env,body(),'dish',async()=>{calls++;return gemini()})).status,200);assert.equal(calls,0);assert.equal(request.model,'openai/gpt-oss-20b');assert.equal(request.reasoning_effort,'low');assert.equal(request.response_format.type,'json_object');assert.ok(!JSON.stringify(request).includes(env.GROQ_API_KEY))}finally{globalThis.fetch=original}
});
test('only current message complexity selects 120B; service context does not',()=>{
 assert.equal(textModel(foodRequest({text:'исправь половину порции',context:'x'.repeat(3000)})),'openai/gpt-oss-120b');assert.equal(textModel(foodRequest({text:'Банан 100 г',context:'x'.repeat(3000)})),'openai/gpt-oss-20b');assert.equal(textModel(foodRequest({text:'x'.repeat(450)})),'openai/gpt-oss-120b');
});
test('missing key and audio preserve the existing provider path',async()=>{
 let calls=0;const primary=async()=>{calls++;return gemini()};await withReserve({},body(),'dish',primary);await withReserve(env,body(),'transcribe',primary);assert.equal(calls,2);
});
test('malformed or truncated Groq answers immediately fall back',async()=>{
 const original=fetch;let calls=0;
 try{for(const reply of [{finish_reason:'length',message:{content:JSON.stringify(food)}},{finish_reason:'stop',message:{content:'{"actions":[{"op":"add","name":"x"}]}'}}]){globalThis.fetch=async()=>Response.json({choices:[reply]});assert.equal((await withReserve(env,body(),'dish',async()=>{calls++;return gemini()})).status,200)}assert.equal(calls,2)}finally{globalThis.fetch=original}
});
test('slow Groq starts Gemini at 1500ms and cancels the losing call',async()=>{
 const original=fetch,timeout=setTimeout,clear=clearTimeout;let cancelled=false;const delays=[];
 globalThis.setTimeout=(fn,ms)=>{delays.push(ms);if(ms===1500)queueMicrotask(fn);return 1};globalThis.clearTimeout=()=>{};
 globalThis.fetch=(_,options)=>new Promise((resolve,reject)=>options.signal.addEventListener('abort',()=>{cancelled=true;reject(new DOMException('aborted','AbortError'))}));
 try{assert.equal((await withReserve(env,body(),'dish',async()=>gemini())).status,200);assert.equal(cancelled,true);assert.ok(delays.includes(1500))}finally{globalThis.fetch=original;globalThis.setTimeout=timeout;globalThis.clearTimeout=clear}
});
test('healthy photos start on Gemini without spending Groq quota',async()=>{
 const original=fetch;let calls=0;globalThis.fetch=async()=>{calls++;return good()};
 try{assert.equal((await withReserve(env,photo(),'photo',async()=>gemini())).status,200);assert.equal(calls,0)}finally{globalThis.fetch=original}
});
test('photo failure activates vision with the full caption and image, never a text model',async()=>{
 const original=fetch;let request;globalThis.fetch=async(_,options)=>{request=JSON.parse(options.body);return good()};
 try{assert.equal((await withReserve(env,photo(),'photo',async()=>new Response('',{status:503}))).status,200);assert.equal(request.model,env.GROQ_VISION_MODEL);assert.equal(request.reasoning_effort,'none');assert.ok(request.messages.at(-1).content.some(p=>p.image_url?.url==='data:image/jpeg;base64,aW1n'));assert.ok(request.messages.at(-1).content.some(p=>p.text?.includes('425 г')));assert.equal(await groqContent({GROQ_API_KEY:'fixture'},photo(),'photo'),null)}finally{globalThis.fetch=original}
});
test('image follow-up retains roles, image and edit target ID',()=>{
 const input=foodRequest({text:'На самом деле 425 г',history:[{role:'user',text:'Обед',image:'aW1n'},{role:'model',text:'Запись id:own-food'}]}),before=JSON.stringify(input),messages=groqMessages(input,'dish');assert.equal(messages[2].role,'assistant');assert.ok(messages[1].content.some(p=>p.image_url));assert.match(messages[2].content,/own-food/);assert.equal(JSON.stringify(input),before);
});
test('compact instruction supports multiple foods and limits catalog duplication',()=>{
 const request=foodRequest({text:'рис 150 г и йогурт 50 г',knownDishes:Array.from({length:100},(_,i)=>({id:'id'+i,n:'Блюдо '+i,aliases:['а','б','в']}))});assert.ok(compactFoodInstruction.length<1800);assert.match(compactFoodInstruction,/несколько продуктов/);assert.match(compactFoodInstruction,/inputText/);assert.ok(!request.contents.at(-1).parts[0].text.includes('id8'));
});
test('when both providers fail, the Gemini quota response remains actionable',async()=>{
 const original=fetch;globalThis.fetch=async()=>Response.json({choices:[]});
 try{const result=await withReserve(env,body(),'dish',async()=>Response.json({error:{code:'quota_exceeded'}},{status:429}));assert.equal(result.status,429);assert.equal((await result.json()).error.code,'quota_exceeded')}finally{globalThis.fetch=original}
});
test('rate exhaustion skips repeated Groq calls during cooldown',async()=>{
 const original=fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response('',{status:429,headers:{'Retry-After':'60'}})};
 try{for(let i=0;i<2;i++)assert.equal((await withReserve(env,body(),'dish',async()=>gemini())).status,200);assert.equal(calls,1)}finally{globalThis.fetch=original}
});
