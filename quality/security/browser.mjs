import {spawn} from 'node:child_process';
import {existsSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {WebSocket} from 'undici';
import {once} from 'node:events';
import {until,pause} from '../lib/lab.mjs';
export function localDevTools(value,expectedPort){
 const url=new URL(value);
 if(url.protocol!=='ws:'||!['127.0.0.1','localhost','[::1]'].includes(url.hostname)||!url.port||url.username||url.password||url.search||url.hash||(expectedPort&&url.port!==expectedPort))throw Error('DevTools debe pertenecer al navegador temporal de loopback');
 return url;
}
export async function checkStoredXss(lab,payload){
 const candidates=[process.env.QUALITY_BROWSER,'/usr/bin/google-chrome','/usr/bin/chromium','C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];const binary=candidates.find(x=>x&&existsSync(x));if(!binary)throw Error('SEG-02 requiere Chromium/Chrome para comprobar ejecución XSS');
 const child=spawn(binary,['--headless=new','--no-sandbox','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+mkdtempSync(join(tmpdir(),'quality-browser-')),'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});let stderr='';child.stderr.on('data',x=>stderr+=x);
 let socket;
 try{
  const endpoint=await until(()=>stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1],20000),debug=localDevTools(endpoint);const base='http://'+debug.host;
  const page=await (await fetch(base+'/json/new?'+encodeURIComponent('http://127.0.0.1:'+lab.port+'/'),{method:'PUT',redirect:'error'})).json();const socketUrl=localDevTools(page.webSocketDebuggerUrl,debug.port);if(socketUrl.hostname!==debug.hostname)throw Error('DevTools cambió de host');socket=new WebSocket(socketUrl);await once(socket,'open');
  let sequence=0;const requests=new Map();socket.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){const r=requests.get(m.id);requests.delete(m.id);m.error?r?.reject(Error(m.error.message)):r?.resolve(m.result);}});
  const call=(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence;requests.set(id,{resolve,reject});socket.send(JSON.stringify({id,method,params}));});
  const evaluate=async expression=>{const value=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(value.exceptionDetails)throw Error('Error al ejecutar escenario del navegador');return value.result.value;};
  await until(()=>evaluate('document.readyState === "complete"'),10000);
  await evaluate(`fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(${JSON.stringify({username:lab.accounts[0].username,password:lab.password})})}).then(r=>r.status)`);
  await call('Page.navigate',{url:'http://127.0.0.1:'+lab.port+'/'});await until(()=>evaluate('!!document.querySelector(\'[data-view="Productos"]\')'),15000);await evaluate('document.querySelector(\'[data-view="Productos"]\').click()');
  await until(()=>evaluate(`document.body.textContent.includes(${JSON.stringify(payload)})`),10000);await pause(500);
  const result=await evaluate('({executed:window.__qualityXss===1,injectedNodes:document.querySelectorAll("img[data-quality-xss]").length})');
  return {...result,browser:binary.split(/[\\/]/).at(-1),payloadShownAsText:true};
 }finally{socket?.close();child.kill();}
}
