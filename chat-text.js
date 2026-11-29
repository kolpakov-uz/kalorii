// Native text selection and clipboard helpers shared by the diary and coach.
const ChatText=(()=>{
 const keys=new WeakMap();let nextKey=0;
 function markup(safeHtml,sent=false){
  if(!sent)return '<div class="message-text">'+safeHtml+'</div>';
  // A native readonly control gives iOS its own word selection and edit menu.
  // The hidden CSS mirror supplies intrinsic width/height without JS resizing.
  return '<div class="message-text message-select" data-text="'+safeHtml+'"><textarea class="message-native" readonly rows="1" inputmode="none" spellcheck="false" aria-label="Отправленное сообщение">'+safeHtml+'</textarea></div>';
 }
 function value(editor){return (editor.matches?.('textarea,input')?editor.value:typeof editor.innerText==='string'?editor.innerText:editor.textContent||'').replace(/\r\n?/g,'\n')}
 function decorate(bubble){
  if(bubble.querySelector('.message-text')||!bubble.textContent.trim())return;
  const text=document.createElement('div');text.className='message-text';
  if(bubble.classList.contains('me')){
   const content=bubble.textContent;
   // Keep a photo outside the text control so its caption remains selectable.
   for(const child of [...bubble.childNodes])if(child.nodeName!=='IMG')child.remove();
   text.classList.add('message-select');text.dataset.text=content;
   const field=document.createElement('textarea');field.className='message-native';field.readOnly=true;field.rows=1;field.inputMode='none';field.spellcheck=false;field.setAttribute('aria-label','Отправленное сообщение');field.textContent=content;text.append(field);
  }else while(bubble.firstChild)text.append(bubble.firstChild);
  bubble.append(text);
 }
 function key(message){
  if(message.task)return message.r+'-'+message.task;
  if(!message.r&&message.ids)return 'unclaimed-'+message.ids.join('-');
  if(!keys.has(message))keys.set(message,'message-'+(++nextKey));return keys.get(message);
 }
 function messageField(root){const field=document.activeElement;return field?.matches('.message-native')&&(!root||root.contains(field))?field:null}
 function snapshot(){const field=messageField();if(field)return {field,start:field.selectionStart,end:field.selectionEnd,direction:field.selectionDirection};const s=window.getSelection?.();return s?.rangeCount?{anchor:s.anchorNode,a:s.anchorOffset,focus:s.focusNode,f:s.focusOffset}:null}
 function restore(saved){
  if(saved?.field?.isConnected){
   const {field,start,end,direction}=saved;
   if(document.activeElement!==field)field.focus({preventScroll:true});
   if(field.selectionStart!==start||field.selectionEnd!==end||field.selectionDirection!==direction)field.setSelectionRange(start,end,direction);
   return;
  }
  if(!saved?.anchor?.isConnected||!saved?.focus?.isConnected)return;
  const s=window.getSelection();
  if(s.anchorNode===saved.anchor&&s.anchorOffset===saved.a&&s.focusNode===saved.focus&&s.focusOffset===saved.f)return;
  try{s.setBaseAndExtent(saved.anchor,saved.a,saved.focus,saved.f)}catch{/* A changed message cannot keep its old range. */}
 }
 function hasSelection(root){const field=messageField(root);if(field&&field.selectionStart!==field.selectionEnd)return true;const s=window.getSelection?.();return !!(root&&s&&!s.isCollapsed&&root.contains(s.anchorNode)&&root.contains(s.focusNode))}
 function reading(root){return !!messageField(root)||hasSelection(root)}
 function reconcile(root,html){
  const saved=snapshot(),template=document.createElement('template');template.innerHTML=html;
  const existing=new Map([...root.children].filter(n=>n.dataset.messageKey).map(n=>[n.dataset.messageKey,n]));
  let cursor=root.firstChild;
  for(const candidate of [...template.content.childNodes]){
   const old=candidate.nodeType===1&&existing.get(candidate.dataset.messageKey),node=old&&old.outerHTML===candidate.outerHTML?old:candidate;
   if(node===cursor)cursor=cursor.nextSibling;else root.insertBefore(node,cursor);
  }
  while(cursor){const next=cursor.nextSibling;cursor.remove();cursor=next}
  restore(saved);
 }
 function allowGesture(target){
  if(target.closest?.('.bub,.ce[contenteditable="true"],.ce[contenteditable="plaintext-only"]'))return true;
  return hasSelection(document.getElementById('sheet'));
 }
 async function write(text){
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return true}}catch{/* Older WebViews may only support the synchronous copy command. */}
  const active=document.activeElement,saved=snapshot(),field=document.createElement('textarea');
  field.value=text;field.readOnly=true;field.setAttribute('aria-hidden','true');field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;font-size:16px;pointer-events:none';
  let copied=false;
  try{document.body.append(field);field.focus({preventScroll:true});field.select();field.setSelectionRange(0,text.length);copied=document.execCommand('copy')===true}catch{/* Failure must never delete text or claim success. */}
  finally{field.remove();if(active?.isConnected)active.focus({preventScroll:true});restore(saved)}
  return copied;
 }
 return {markup,value,decorate,key,hasSelection,reconcile,allowGesture,reading,write};
})();
