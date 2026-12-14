// Isolated localhost-only app preview. This script is never included by the
// published app. It cannot contact production services or use a real diary.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};
const bootstrap=`
window.Telegram={WebApp:{initData:'local-synthetic-only',initDataUnsafe:{user:{id:12345001}},colorScheme:'dark',isVersionAtLeast:()=>false,onEvent(){},ready(){},expand(){}}};
const previewKey='kalorii-v1-telegram-12345001';
if(!localStorage.getItem(previewKey))localStorage.setItem(previewKey,JSON.stringify({profile:{sex:'m',a:30,h:180,w:80,act:1.2,goal:'keep'},nutrition:{version:1,rows:[],defaults:{}}}));
window.fetch=async (url,options={})=>{
 const target=new URL(typeof url==='string'?url:url.url,location.href);
 if(target.hostname!=='kalorii-ai.crytime04.workers.dev')throw Error('Preview network disabled');
 const data=JSON.parse(options.body||'{}');
 const mock=String(data.text||'').includes('макароны')?{actions:[{op:'add',name:'Макароны варёные',grams:300,inputText:data.text,kcal100:158,protein100:5.8,fat100:.93,carbs100:30.86}],reply:'Тестовый ответ ИИ: готовый вес.'}:{actions:[],reply:'ИИ заменён тестовым ответом; пример для проверки: макароны варёные 300 г.'};
 return Response.json(data.mode==='access'?{allowed:true}:data.mode==='nutrition'?{text:'{"rows":[]}'}:{text:JSON.stringify(mock)});
};
document.addEventListener('DOMContentLoaded',()=>{
 const banner=document.createElement('div');banner.id='preview-banner';banner.textContent='Тестовая версия · Вымышленные данные · ИИ отключён';banner.style.cssText='padding:6px 12px;text-align:center;font:12px system-ui;background:#143b2b;color:#b9f5d7';document.body.prepend(banner);
});`;
export function createPreviewServer(){return http.createServer(async(req,res)=>{
 try{
  // No public host names / DNS rebinding. The listener itself is loopback only.
  if(!/^127\.0\.0\.1:\d+$/.test(req.headers.host||''))throw Error('host');
  const name=decodeURIComponent(new URL(req.url,'http://localhost').pathname),parts=name.split('/').filter(Boolean);
  if(name==='/__preview.js'){res.writeHead(200,{'Content-Type':types['.js'],'Cache-Control':'no-store'});res.end(bootstrap);return}
  if(parts.some(p=>p.startsWith('.'))||['worker','node_modules','scripts'].includes(parts[0])||name==='/sw.js')throw Error('private');
  const file=path.resolve(root,'.'+(name==='/'?'/index.html':name)),type=types[path.extname(file)];if(!file.startsWith(root)||!type)throw Error('path');
  let body=await fs.readFile(file);
  if(path.extname(file)==='.html')body=body.toString('utf8').replace(/<script\b[^>]*src="https:[^>]*><\/script>/gi,'').replace(/<link\b[^>]*href="https:[^>]*>/gi,'').replace('<head>','<head><script src="/__preview.js"></script>');
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'none'; frame-src 'none'; form-action 'none'"});res.end(body);
 }catch{res.writeHead(404);res.end('Not found')}
})}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 createPreviewServer().listen(4187,'127.0.0.1',()=>console.log('Local synthetic preview: http://127.0.0.1:4187 (AI disabled)'));
}
