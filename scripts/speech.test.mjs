import test from 'node:test';
import assert from 'node:assert/strict';
import {transcriptionBody,groqTranscription,speechResult} from '../worker/voice.js';
import worker from '../worker/index.js';
import {telegramEnvFixture,telegramPayload} from './telegram-fixture.mjs';
const result={text:'Творог 1%, 200 граммов и два яйца.',segments:[{avg_logprob:-.1,no_speech_prob:.01,compression_ratio:1.2}]};
function fixture(id=5101,silent=false){
 const wav=Buffer.alloc(32044);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVE',8);wav.write('fmt ',12);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(16000,24);wav.writeUInt32LE(32000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);if(!silent)wav.writeInt16LE(400,44);
 const storage=new Map(),env={...telegramEnvFixture,GROQ_API_KEY:'speech-fixture-only',GEMINI_KEY:'gemini-fixture-only',MODEL:'gemini-3.5-flash-lite',MODEL_FALLBACKS:'',TELEGRAM_ALLOWED_IDS:JSON.stringify([id]),SUBS:{get:async k=>storage.get(k)||null,put:async(k,v)=>storage.set(k,v)}};
 const audio=wav.toString('base64'),send=(value=audio,extra={})=>worker.fetch(new Request('https://fixture.test',{method:'POST',headers:{Origin:'https://kolpakov-uz.github.io'},body:JSON.stringify(telegramPayload({mode:'transcribe',audio:value,...extra},id))}),env);
 return {wav,audio,env,send};
}
test('dedicated ASR uploads the validated WAV and preserves the established text contract',async t=>{
 const x=fixture();let calls=0;
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  calls++;assert.equal(url,'https://api.groq.com/openai/v1/audio/transcriptions');assert.ok(options.body instanceof FormData);assert.equal(options.body.get('model'),'whisper-large-v3');assert.equal(options.body.get('response_format'),'verbose_json');assert.equal(options.body.get('temperature'),'0');assert.equal(options.body.get('language'),null);assert.equal(options.headers['Content-Type'],undefined);assert.deepEqual(Buffer.from(await options.body.get('file').arrayBuffer()),x.wav);return Response.json(result);
 });
 const response=await x.send();assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:result.text});assert.equal(calls,1);
});
test('silence does not spend an AI request or hallucinate a meal',async t=>{
 const x=fixture(5102,true);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('must not call')});
 const response=await x.send();assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:''});assert.equal(calls,0);
 assert.deepEqual(speechResult({text:'Спасибо за просмотр.',segments:[{avg_logprob:-1.5,no_speech_prob:.9,compression_ratio:1.2}]}),{text:''});
});
test('uncertain recognition remains complete but is explicitly marked for review',()=>{
 for(const change of [{avg_logprob:-1.2},{no_speech_prob:.8},{compression_ratio:3}]){
  const data=speechResult({...result,segments:[{...result.segments[0],...change}]});assert.equal(data.text,result.text);assert.equal(data.reviewRequired,true);
 }
 assert.equal(speechResult({text:result.text}).reviewRequired,true);assert.equal(speechResult({text:'x'.repeat(6001)}),null);assert.equal(speechResult({actions:[]}),null);
});
test('free ASR quota failure uses Gemini and does not repeatedly call an unavailable ASR route',async t=>{
 const x=fixture(5103);let speech=0,gemini=0;
 t.mock.method(globalThis,'fetch',async url=>{
  if(String(url).includes('api.groq.com')){speech++;return Response.json({error:'private failure'},{status:429,headers:{'Retry-After':'30'}})}
  gemini++;return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify({transcript:result.text})}]}}]});
 });
 for(let i=0;i<2;i++){const response=await x.send();assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:result.text})}
 assert.equal(speech,1);assert.equal(gemini,2);
});
test('invalid WAV never reaches either provider even with the reserve configured',async t=>{
 const x=fixture(5104);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('must not call')});const response=await x.send('invalid');assert.equal(response.status,400);assert.equal(calls,0);
 assert.equal(await groqTranscription(x.env,{}),null);
});
test('ASR confidence is returned to the client instead of claiming safe automatic submission',async t=>{
 const x=fixture(5105);t.mock.method(globalThis,'fetch',async()=>Response.json({...result,segments:[{...result.segments[0],avg_logprob:-1.5}]}));const response=await x.send();assert.equal(response.status,200);assert.deepEqual(await response.json(),{text:result.text,reviewRequired:true});
});
test('a malformed task identifier is rejected before spending the speech quota',async t=>{
 const x=fixture(5106);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('must not call')});const response=await x.send(x.audio,{requestId:'invalid id'});assert.equal(response.status,400);assert.equal(calls,0);
});
