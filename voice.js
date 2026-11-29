/* Audio stays in memory. Sending a recording is an explicit, one-shot action. */
let VOICE=null,VOICE_RETRY=null;
const MIC_ICON='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/></svg>';
function voiceButton(id){return `<button type="button" class="mic" data-voice="${id}" aria-label="Ввести голосом" title="Ввести голосом" onpointerdown="event.preventDefault()" onclick="voiceToggle('${id}')">${MIC_ICON}</button>`}
function voiceCanSend(id){return !!(VOICE&&VOICE.id===id&&!VOICE.autoSend&&['recording','processing'].includes(VOICE.phase))}
function voiceDraft(target){return (typeof ChatText==='undefined'?target.textContent:ChatText.value(target)).trim()}
function voiceContext(id){return {key:id==='ai'&&typeof hk==='function'?hk():'',reply:id==='ai'&&typeof foodReply!=='undefined'?foodReply:null,file:id==='ai'&&typeof AF!=='undefined'?AF:null}}
function voiceSend(id){
 const s=VOICE;if(!voiceCanSend(id))return false;
 s.autoSend=true;s.sendContext=voiceContext(id);s.sendDraft=voiceDraft(s.target);
 if(s.phase==='recording'){s.phase='stopping';voicePaint();s.recorder.stop()}else{voiceStatus(s,'Распознаю и отправлю сообщение…');voicePaint()}
 return true;
}
function voicePaint(){
 document.querySelectorAll('[data-voice]').forEach(b=>{const active=VOICE&&b.dataset.voice==VOICE.id,recording=!!active&&VOICE.phase=='recording';b.disabled=!!VOICE&&!active;b.classList.toggle('recording',recording);if(!recording)b.style?.removeProperty('--voice-level');b.setAttribute('aria-label',active?(recording?'Остановить запись':'Отменить голосовой ввод'):'Ввести голосом');b.innerHTML=recording?'<span class="mic-stop"></span>':MIC_ICON});
 document.querySelectorAll('.ce').forEach(t=>sbtn(t));
}
function voiceStatus(session,text){if(VOICE!==session&&VOICE_RETRY!==session)return;let bar=document.getElementById('voice-status');if(!bar){bar=document.createElement('div');bar.id='voice-status';bar.className='voice-status';const status=document.createElement('span');status.setAttribute('role','status');status.setAttribute('aria-live','polite');const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Отмена';cancel.onclick=voiceCancel;bar.append(status,cancel);session.target.closest('.cmp,.send').before(bar)}bar.firstChild.textContent=text;}
function voiceClock(seconds){seconds=Math.max(0,Math.floor(seconds));return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`}
function voiceLevel(previous,rms){const target=Math.min(1,Math.max(0,(rms-.012)*8));const level=previous+(target-previous)*(target>previous?.4:.12);return level<.002?0:level}
function voiceMeter(s){
 if(!s.audioContext)return;
 try{
  s.source=s.audioContext.createMediaStreamSource(s.stream);s.analyser=s.audioContext.createAnalyser();s.analyser.fftSize=512;s.source.connect(s.analyser);
  const samples=new Uint8Array(s.analyser.fftSize);s.level=0;
  const frame=()=>{if(VOICE!==s||s.phase!='recording')return;s.analyser.getByteTimeDomainData(samples);let energy=0;for(const sample of samples)energy+=((sample-128)/128)**2;s.level=voiceLevel(s.level,Math.sqrt(energy/samples.length));s.button?.style.setProperty('--voice-level',s.level.toFixed(3));s.frame=requestAnimationFrame(frame)};
  s.frame=requestAnimationFrame(frame);
 }catch{/* Recording still works when a device cannot provide a meter. */}
}
function voiceRelease(s){
 clearInterval(s.timer);s.cancelWait?.();
 if(s.frame!=null)cancelAnimationFrame(s.frame);
 try{s.source?.disconnect();s.analyser?.disconnect()}catch{}
 try{if(s.audioContext&&s.audioContext.state!='closed')s.audioContext.close().catch(()=>{})}catch{}
 s.button?.style.setProperty('--voice-level','0');s.stream?.getTracks().forEach(t=>t.stop());
}
function voiceCancel(){const s=VOICE||VOICE_RETRY;if(!s)return;VOICE=VOICE_RETRY=null;s.cancelled=true;s.controller?.abort();voiceRelease(s);s.blob=null;s.parts=null;if(s.recorder?.state=='recording')s.recorder.stop();document.getElementById('voice-status')?.remove();voicePaint();}
async function voiceToggle(id){
 if(VOICE){if(VOICE.id==id&&VOICE.phase=='recording')VOICE.recorder.stop();else voiceCancel();return}
 if(VOICE_RETRY)voiceCancel();
 const target=document.getElementById(id);if(!target)return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder)return toast('Откройте приложение в современном браузере по HTTPS.',{type:'warning',title:'Голосовой ввод недоступен'});
 kbClose();target.blur();const s={id,target,phase:'permission',chunks:[],cancelled:false};VOICE=s;voiceStatus(s,'Разрешите доступ к микрофону');voicePaint();
 try{
  // Created inside the tap gesture so Safari can run the input analyser.
  const C=window.AudioContext||window.webkitAudioContext;
  if(C){try{s.audioContext=new C();s.audioContext.resume().catch(()=>{})}catch{}}
  s.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
  if(VOICE!==s){voiceRelease(s);return}
  const mime=['audio/webm;codecs=opus','audio/mp4','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  s.recorder=new MediaRecorder(s.stream,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:32000});
  s.recorder.ondataavailable=e=>{if(e.data.size)s.chunks.push(e.data)};
  s.recorder.onerror=()=>{if(VOICE===s){voiceCancel();toast('Попробуйте записать сообщение ещё раз.',{type:'error',title:'Запись прервалась'})}};
  s.recorder.onstop=()=>voiceFinish(s);s.started=Date.now();s.recorder.start(250);s.phase='recording';
  s.button=document.querySelector(`[data-voice="${id}"]`);
  const tick=()=>voiceStatus(s,`Запись ${voiceClock((Date.now()-s.started)/1000)} · нажмите ■`);tick();s.timer=setInterval(tick,1000);voicePaint();voiceMeter(s);
 }catch(e){if(VOICE!==s)return;voiceCancel();toast(e.name=='NotAllowedError'?'Разрешите доступ к микрофону в настройках браузера.':e.name=='NotFoundError'?'Подключите микрофон и попробуйте снова.':'Попробуйте включить микрофон ещё раз.',{type:'warning',title:e.name=='NotAllowedError'?'Нужен доступ к микрофону':e.name=='NotFoundError'?'Микрофон не найден':'Микрофон недоступен'});}
}
function voiceWav(buffer){
 const count=buffer.length,out=new ArrayBuffer(44+count*2),v=new DataView(out);const str=(at,t)=>{for(let i=0;i<t.length;i++)v.setUint8(at+i,t.charCodeAt(i))};
 str(0,'RIFF');v.setUint32(4,36+count*2,true);str(8,'WAVE');str(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,16000,true);v.setUint32(28,32000,true);v.setUint16(32,2,true);v.setUint16(34,16,true);str(36,'data');v.setUint32(40,count*2,true);
 const channels=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));for(let i=0;i<count;i++){let x=0;for(const c of channels)x+=c[i];x=Math.max(-1,Math.min(1,x/channels.length));v.setInt16(44+i*2,x<0?x*32768:x*32767,true)}return new Uint8Array(out);
}
function voiceSegments(buffer){
 const parts=[];let start=0;
 while(start<buffer.length){let end=Math.min(start+16000*28,buffer.length);
  // Prefer a quiet boundary; keep every sample exactly once, including the tail.
  if(end<buffer.length){const channel=buffer.getChannelData(0);let best=Infinity,boundary=end;for(let at=end-16000*4;at+320<=end;at+=320){let energy=0;for(let i=at;i<at+320;i++)energy+=channel[i]*channel[i];if(energy<best){best=energy;boundary=at+160}}if(best<.000225)end=boundary;}
  const from=start,to=end;parts.push({length:to-from,numberOfChannels:buffer.numberOfChannels,getChannelData:i=>buffer.getChannelData(i).subarray(from,to)});start=end;
 }return parts;
}
async function voiceEncode(blob){
 const C=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!C)throw Error('codec');const context=new C(1,1,16000),buffer=await context.decodeAudioData(await blob.arrayBuffer());
 return voiceSegments(buffer).map(part=>{const bytes=voiceWav(part);let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(binary)});
}
function voiceDelay(s,ms){return new Promise(resolve=>{
 const until=Date.now()+ms;let timer;
 const done=()=>{clearTimeout(timer);s.cancelWait=null;resolve()};
 const tick=()=>{if(VOICE!==s)return done();const left=until-Date.now();if(left<=0)return done();voiceStatus(s,`${s.waitReason||'Повтор распознавания'} через ${Math.ceil(left/1000)} с…`);timer=setTimeout(tick,Math.min(1000,left))};
 s.cancelWait=done;tick();
})}
function voiceRetryAfter(response,data){
 const delays=[],body=Number(data.retryAfter),header=response.headers?.get?.('Retry-After');
 if(Number.isFinite(body)&&body>0)delays.push(body);
 if(header!=null&&String(header).trim()){
  const seconds=Number(header),delay=Number.isFinite(seconds)?seconds:(Date.parse(header)-Date.now())/1000;
  if(Number.isFinite(delay)&&delay>0)delays.push(delay);
 }
 return Math.max(0,...delays);
}
function voiceWaitReason(code){return code==='rate'?'Слишком частые запросы. Повтор':code==='quota'?'Ожидание обновления квоты. Повтор':code==='timeout'||code==='AbortError'?'Сервис не успел ответить. Повтор':code==='TypeError'||code==='network'?'Нет связи с сервисом. Повтор':code==='transcript'?'Ответ не удалось прочитать. Повтор':'Сервис временно недоступен. Повтор'}
async function voiceRequest(s,audio){
 for(let attempt=0;attempt<2;attempt++){
  if(VOICE!==s)throw Error('cancelled');
  const pause=Math.max(0,(s.notBefore||0)-Date.now());
  if(pause)await voiceDelay(s,pause);
  if(VOICE!==s)throw Error('cancelled');
  s.notBefore=0;
  voiceStatus(s,s.parts?.length>1?`Распознаю речь… ${(s.nextPart||0)+1} / ${s.parts.length}`:'Распознаю речь…');
  s.controller=new AbortController();s.timeout=setTimeout(()=>s.controller.abort(),45000);
  try{
   s.lastRequest=Date.now();
   const response=typeof PrivateAccess!=='undefined'?await PrivateAccess.request({mode:'transcribe',audio},{signal:s.controller.signal}):await fetch(API,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:'transcribe',audio}),signal:s.controller.signal});
   const payload=await response.json().catch(()=>({})),data=payload&&typeof payload==='object'?payload:{};
   if(!response.ok){
    const code=data.error|| (response.status==429?'rate':'unavailable');
    const permanent=['quota','audio_rejected','bad_audio','ai_access','ai_model','ai_billing','ai_request'].includes(code);
    const transient=!permanent&&(data.retryable===true||data.retryable!==false&&response.status>=500);
    throw Object.assign(Error(code),{transient,retryAfter:voiceRetryAfter(response,data)});
   }
   if(typeof data.text!=='string')throw Object.assign(Error('transcript'),{transient:true});
   if(data.reviewRequired===true)s.reviewRequired=true;
   return data.text.trim();
  }catch(error){
   if(VOICE!==s)throw error;
   const transient=error.transient||['AbortError','TypeError'].includes(error.name);
   const delay=Math.max(0,Number(error.retryAfter)||0)*1000;
   if(transient||delay)s.notBefore=Math.max(s.notBefore||0,Date.now()+Math.max(delay,transient?5200:0));
   s.waitReason=voiceWaitReason(error.name==='AbortError'||error.name==='TypeError'?error.name:error.message);
   if(!transient||attempt||delay>30000)throw error;
  }finally{clearTimeout(s.timeout)}
 }
}
function voiceInsert(s,text){
 if(!text||VOICE!==s||!s.target.isConnected)return;
 kbFlush();const existing=voiceDraft(s.target);if(s.autoSend&&existing!==s.sendDraft){s.autoSend=false;s.draftChanged=true}s.target.textContent=existing+(existing?' ':'')+text;
 if(s.autoSend)s.sendDraft=voiceDraft(s.target);
 if(typeof CK!='undefined'&&CK&&KT===s.target)kbSync(true);gr(s.target);
}
function voiceKeepForRetry(s){
 VOICE=null;VOICE_RETRY=s;voicePaint();voiceStatus(s,'Запись доступна для повтора');
 const bar=document.getElementById('voice-status');if(!bar?.append)return;
 const retry=document.createElement('button');retry.type='button';retry.textContent='Повторить';retry.onclick=()=>voiceRetry(s);bar.insertBefore(retry,bar.lastChild);
}
function voiceRetry(s=VOICE_RETRY){if(!s||VOICE||VOICE_RETRY!==s||!s.target.isConnected)return;VOICE_RETRY=null;VOICE=s;document.getElementById('voice-status')?.remove();return voiceFinish(s)}
function voiceFailure(s,error){
 const code=error.name=='AbortError'?'timeout':error.name=='TypeError'?'network':error.message=='bad_audio'?'audio_rejected':error.message;
 const messages={rate:['Слишком частые запросы','Дождитесь паузы и нажмите «Повторить».'],quota:['Дневная квота ИИ исчерпана','Повторите после обновления квоты. Запись доступна в этом окне.'],unavailable:['Сервис временно недоступен','Нажмите «Повторить» позже — запись доступна в этом окне.'],transcript:['Ответ распознавания не удалось прочитать','Нажмите «Повторить», чтобы обработать запись ещё раз.'],short:['Запись слишком короткая','Скажите несколько слов и повторите запись.'],empty:['Запись пуста','Попробуйте записать сообщение ещё раз.'],codec:['Не удалось прочитать аудио','Браузер не смог подготовить запись. Попробуйте записать ещё раз.'],network:['Нет связи с сервисом','Проверьте интернет и нажмите «Повторить».'],timeout:['Сервис не успел ответить','Нажмите «Повторить», чтобы отправить запись снова.'],audio_rejected:['Сервис отклонил запись','Попробуйте записать сообщение ещё раз.'],ai_access:['Распознавание недоступно','Сервис не предоставил доступ. Запись можно повторить после восстановления доступа.'],ai_model:['Модель распознавания недоступна','Попробуйте повторить позже. Запись доступна в этом окне.'],ai_billing:['Доступ к ИИ приостановлен','Попробуйте позже. Запись доступна в этом окне.'],ai_request:['Сервис не принял запрос','Попробуйте повторить позже. Запись доступна в этом окне.']};
 const [title,message]=messages[code]||['Не удалось распознать запись','Сервис временно не ответил. Нажмите «Повторить».'];
 const retry=!!s.blob&&s.target.isConnected&&!['short','empty','codec','audio_rejected'].includes(code);
 if(retry)voiceKeepForRetry(s);else voiceCancel();
 const draft=s.target.textContent.trim()?' Набранный текст остался в поле.':'';
 toast(message+draft,{type:['short','empty','codec'].includes(code)?'warning':'error',title});
}
async function voiceFinish(s){
 voiceRelease(s);if(VOICE!==s||s.cancelled)return;s.phase='processing';voiceStatus(s,'Распознаю речь…');voicePaint();
 try{
  if(Date.now()-s.started<450)throw Error('short');
  if(!s.blob){s.blob=new Blob(s.chunks,{type:s.recorder.mimeType});s.chunks=[]}if(!s.blob.size)throw Error('empty');
  if(!s.parts){let encoded;try{encoded=await voiceEncode(s.blob)}catch{throw Error('codec')}s.parts=Array.isArray(encoded)?encoded:[encoded]}
  for(let i=s.nextPart||0;i<s.parts.length;i++){
   if(VOICE!==s||!s.target.isConnected)return;voiceStatus(s,s.parts.length>1?`Распознаю речь… ${i+1} / ${s.parts.length}`:'Распознаю речь…');
   const text=await voiceRequest(s,s.parts[i]);if(VOICE!==s||!s.target.isConnected)return;
   voiceInsert(s,text);s.hasSpeech=!!(s.hasSpeech||text);s.nextPart=i+1;
  }
  if(!s.hasSpeech){voiceCancel();toast('Говорите чуть ближе к микрофону и попробуйте снова.',{type:'warning',title:'Не удалось расслышать'});return}
  const context=voiceContext(s.id),sameContext=!s.sendContext||context.key===s.sendContext.key&&context.reply===s.sendContext.reply&&context.file===s.sendContext.file;
  const send=s.autoSend&&!s.reviewRequired&&sameContext&&!s.submitted;
  if(send)s.submitted=true;
  voiceCancel();
  if(send){if(s.id==='ai'&&typeof sendFood==='function')await sendFood();else if(s.id==='ci'&&typeof ask==='function')await ask();return}
  toast(s.reviewRequired?'Речь распознана неуверенно. Проверьте текст перед отправкой.':s.draftChanged||!sameContext?'Черновик или выбранный день изменился. Проверьте текст и отправьте вручную.':'Проверьте и при необходимости отредактируйте перед отправкой.',{type:s.reviewRequired?'warning':'success',title:'Текст готов'});
 }catch(e){if(VOICE!==s)return;voiceFailure(s,e);}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)voiceCancel()});
window.addEventListener('pagehide',voiceCancel);
