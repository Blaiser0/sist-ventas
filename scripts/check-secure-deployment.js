import {fetch} from 'undici';
import {secret} from '../src/db.js';
import {trustedAgent} from '../src/tls.js';
import {readFileSync,writeFileSync} from 'node:fs';
const dispatcher=trustedAgent(),report={date:new Date().toISOString(),central:'https://127.0.0.1:4100',status:'Pendiente'};
try{
 const health=await fetch(report.central+'/health',{dispatcher,signal:AbortSignal.timeout(5000)});if(!health.ok||!(await health.json()).ok)throw Error('Central TLS no disponible');
 const summary=await fetch(report.central+'/summary',{dispatcher,headers:{Authorization:`Bearer ${secret()}`},signal:AbortSignal.timeout(5000)});if(!summary.ok)throw Error('Central no autenticada');report.centralSales=(await summary.json()).sales.length;
 report.encryptedFiles=['caja-01','caja-02','central'].map(name=>({name,plainSqliteHeader:readFileSync(`data/${name}.sqlite`).subarray(0,16).toString()==='SQLite format 3\0'}));if(report.encryptedFiles.some(f=>f.plainSqliteHeader))throw Error('Hay una base sin cifrar');
 const login=await fetch('http://127.0.0.1:3100/api/login',{method:'POST',body:JSON.stringify({username:'cajero',password:'Caja2026!'})});if(!login.ok)throw Error('No se pudo verificar la caja local');const cookie=login.headers.get('set-cookie').split(';')[0];
 const response=await fetch('http://127.0.0.1:3100/api/state',{headers:{Cookie:cookie}});if(!response.ok)throw Error('El historial local no supera verificación');const state=await response.json();report.localSales=state.sales.length;report.connected=state.sync.connected;report.pending=state.queue.length;if(!report.connected)throw Error('La caja no detecta central por TLS');
 await fetch('http://127.0.0.1:3100/api/logout',{method:'POST',headers:{Cookie:cookie}});report.status='Aprobado';
}catch(e){report.status='Fallido';report.error=e.message;process.exitCode=1;}
finally{await dispatcher?.close();writeFileSync('docs/evidencia-despliegue-seguro.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
