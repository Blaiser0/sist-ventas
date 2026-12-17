// Sesión gestionada por el arnés: Cookie inyectada solo en el sitio local autorizado.
// Método documentado por ZAP: https://www.zaproxy.org/docs/authentication/handling-auth-yourself/
import {spawn,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createLab,until,pause} from '../lib/lab.mjs';
import {save,provenance,reportRoot} from '../lib/report.mjs';
import {dockerBinary} from '../lib/tools.mjs';
const image=process.env.QUALITY_ZAP_IMAGE||'ghcr.io/zaproxy/zaproxy:2.16.1',name='nexo-quality-'+randomBytes(5).toString('hex');let lab,temporary;
try{
 if(process.platform!=='linux')throw Error('ZAP requiere Linux y Docker con red host en este arnés; no se ejecutó escaneo anónimo alternativo');
 if(spawnSync(dockerBinary,['info'],{stdio:'ignore'}).status!==0)throw Error('Docker no disponible');
 lab=await createLab({sync:false,users:2});const cookie=await lab.login(0),apiKey=randomBytes(24).toString('hex'),tmp=mkdtempSync(join(tmpdir(),'quality-zap-')),envFile=join(tmp,'zap.env');temporary=tmp;
 writeFileSync(envFile,`ZAP_AUTH_HEADER=Cookie\nZAP_AUTH_HEADER_VALUE=${cookie}\nZAP_AUTH_HEADER_SITE=127.0.0.1:${lab.port}\n`,{mode:0o600});
 const run=spawn(dockerBinary,['run','--rm','--name',name,'--network','host','--env-file',envFile,image,'zap.sh','-daemon','-host','127.0.0.1','-port','48090','-config','api.key='+apiKey],{stdio:['ignore','ignore','ignore']});run.on('error',()=>{});
 const api=async(component,type,action,params={})=>{const url=new URL(`http://127.0.0.1:48090/JSON/${component}/${type}/${action}/`);url.search=new URLSearchParams({apikey:apiKey,...params});const res=await fetch(url,{signal:AbortSignal.timeout(15000)});const data=await res.json();if(!res.ok||data.code)throw Error('ZAP API '+action+': '+(data.message||res.status));return data;};
 await until(async()=>{try{return await api('core','view','version');}catch{return false;}},120000);
 const version=(await api('core','view','version')).version;if(version!=='2.16.1')throw Error('Versión ZAP inesperada: '+version);
 const target=`http://127.0.0.1:${lab.port}`,context=(await api('context','action','newContext',{contextName:'NEXO-laboratorio'})).contextId;
 await api('context','action','includeInContext',{contextName:'NEXO-laboratorio',regex:target.replaceAll('.','\\.')+'/api/(state|products(/lookup.*)?)'});
 await api('context','action','setContextInScope',{contextName:'NEXO-laboratorio',booleanInScope:'true'});
 const paths=['/api/state','/api/products/lookup?code=775000001'];const before=[];
 for(const path of paths){const response=await api('core','action','sendRequest',{request:`GET ${target+path} HTTP/1.1\r\nHost: 127.0.0.1:${lab.port}\r\nCookie: ${cookie}\r\n\r\n`,followRedirects:'false'});const messages=response.sendRequest||[];if(!messages.some(m=>/^HTTP\/\S+ 200/.test(m.responseHeader||'')))throw Error('ZAP no accedió con sesión a '+path);before.push({path,status:200});}
 // Omitir URL inicia el contexto exacto ya sembrado; /api no es una ruta incluida.
 const scan=(await api('ascan','action','scan',{recurse:'true',inScopeOnly:'true',contextId:context})).scan;
 await until(async()=>Number((await api('ascan','view','status',{scanId:scan})).status)===100,600000);
 await until(async()=>Number((await api('pscan','view','recordsToScan')).recordsToScan)===0,120000);
 const messageIds=(await api('ascan','view','messagesIds',{scanId:scan})).messagesIds||[];let protectedSuccess=0;
 for(const id of messageIds.slice(0,5000)){const m=(await api('core','view','message',{id})).message;if(m&&/^HTTP\/\S+ 200/.test(m.responseHeader||'')&&m.requestHeader?.includes('/api/state'))protectedSuccess++;}
 if(!protectedSuccess)throw Error('No hay evidencia de respuestas protegidas autenticadas durante el escaneo activo');
 const alerts=(await api('core','view','alerts',{baseurl:target,start:'0',count:'10000'})).alerts||[];
 const safe=alerts.map(a=>({pluginId:a.pluginId,name:a.name,risk:a.risk,confidence:a.confidence,url:a.url,parameter:a.param,description:a.description,solution:a.solution,triage:['High','Critical'].includes(a.risk)?'Pendiente de revisión; bloquea aprobación':'Registrar y revisar'}));save('zap-alerts.json',{image,version:(await api('core','view','version')).version,alerts:safe});
 const escape=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 writeFileSync(join(reportRoot,'zap-alerts.html'),'<!doctype html><html lang="es"><meta charset="utf-8"><title>ZAP NEXO</title><h1>Escaneo activo autenticado de laboratorio</h1><p>Las alertas altas sin revisar bloquean la aprobación.</p><table><tr><th>Alerta</th><th>Riesgo</th><th>Ruta</th><th>Triage</th></tr>'+safe.map(a=>`<tr><td>${escape(a.name)}</td><td>${escape(a.risk)}</td><td>${escape(a.url)}</td><td>${escape(a.triage)}</td></tr>`).join('')+'</table></html>');
 const high=safe.filter(a=>['High','Critical'].includes(a.risk));const post=await lab.request('/api/state',{cookie});if(post.status!==200)throw Error('La sesión no sigue autenticada al finalizar');
 save('SEG-01.json',{...provenance(),id:'SEG-01',status:high.length?'failed':'passed',image,protectedEndpoints:before,authenticatedActiveResponses:protectedSuccess,highUnresolved:high.length,confirmedHigh:0,triage:'No se descartan alertas altas automáticamente. Toda alta sin resolver bloquea el gate.'});if(high.length)process.exitCode=1;
}catch(error){save('SEG-01.json',{...provenance(),id:'SEG-01',status:'pending',error:error.message});process.exitCode=1;}
finally{spawnSync(dockerBinary,['rm','-f',name],{stdio:'ignore'});await lab?.close();if(temporary?.startsWith(join(tmpdir(),'quality-zap-')))rmSync(temporary,{recursive:true,force:true});}
