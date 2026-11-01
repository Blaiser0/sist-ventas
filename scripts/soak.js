import {trustedAgent} from '../src/tls.js';
import {fetch} from 'undici';
import {spawn} from 'node:child_process';
import {writeFileSync} from 'node:fs';
import {performance} from 'node:perf_hooks';
import {randomUUID} from 'node:crypto';
const duration=8*3600000,started=performance.now(),wall=Date.now(),url='http://127.0.0.1:3118';
const database='data/soak-'+randomUUID()+'.sqlite';
const report={start:new Date().toISOString(),status:'Pendiente',checks:[],scope:'Caja HTTP aislada; central apagada; reinicio real del proceso cada hora'};
let child,cookie,last=started,busy=false,timer,stopped=false,restarts=0;
const persist=()=>writeFileSync('docs/evidencia-8h.json',JSON.stringify(report,null,2));
async function startWorker(){
 child=spawn(process.execPath,['scripts/soak-worker.js'],{stdio:['ignore','pipe','pipe'],windowsHide:true,env:{...process.env,POS_SOAK_DB:database}});
 let errors='';child.stderr.on('data',b=>errors+=b);child.on('error',e=>errors+=e.message);
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('Tiempo de inicio agotado')),10000);child.stdout.on('data',b=>{if(String(b).includes('SOAK_READY')){clearTimeout(timeout);resolve();}});child.once('exit',()=>{clearTimeout(timeout);reject(Error('La caja de ensayo no inició: '+errors));});child.once('error',e=>{clearTimeout(timeout);reject(e);});});
 for(let i=0;i<100;i++){try{const response=await fetch(url+'/api/login',{method:'POST',body:JSON.stringify({username:'admin',password:'Admin2026!'}),signal:AbortSignal.timeout(1000)});if(!response.ok)throw Error('Login de ensayo rechazado');cookie=response.headers.get('set-cookie').split(';')[0];return;}catch{if(child.exitCode!==null)throw Error('Caja de ensayo no inició: '+errors);await new Promise(r=>setTimeout(r,100));}}
 throw Error('La caja de ensayo no respondió');
}
async function stopWorker(){if(child&&child.exitCode===null){const worker=child;await new Promise(resolve=>{worker.once('exit',resolve);worker.kill();});}child=null;}
async function ensureOffline(){let available=false;try{const r=await fetch('https://127.0.0.1:4100/health',{dispatcher:trustedAgent(),signal:AbortSignal.timeout(2000)});available=r.ok;}catch{}if(available)throw Error('La central respondió. Detén npm run central antes del ensayo.');}
async function step(){
 if(busy||stopped)return;busy=true;
 try{
  const now=performance.now();if(now-last>90000)throw Error('Interrupción de más de 90 segundos: posible suspensión del equipo');
  if(Math.abs((Date.now()-wall)-(now-started))>5000)throw Error('Cambio del reloj detectado; ensayo inválido');
  last=now;await ensureOffline();if(!child)await startWorker();
  const hour=Math.floor((now-started)/3600000);if(hour>restarts){await stopWorker();await startWorker();restarts=hour;}
  const response=await fetch(url+'/api/sales',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify({requestId:randomUUID(),items:[{productId:'775000008',quantity:1}],cash:500}),signal:AbortSignal.timeout(5000)});
  if(!response.ok)throw Error('No se pudo registrar venta por HTTP: '+await response.text());
  const sale=await response.json(),stateResponse=await fetch(url+'/api/state',{headers:{Cookie:cookie},signal:AbortSignal.timeout(5000)});
  if(!stateResponse.ok)throw Error('No se pudo consultar historial local');const state=await stateResponse.json();
  const ids=new Set(state.sales.map(s=>s.id));if(!ids.has(sale.id)||report.checks.some(c=>!ids.has(c.saleId)))throw Error('Se perdió una venta de una muestra anterior');
  report.checks.push({at:new Date().toISOString(),elapsedMs:performance.now()-started,saleId:sale.id,persisted:ids.size,restarts,centralReachable:false});report.elapsedMs=performance.now()-started;
  if(report.elapsedMs>=duration){report.status='Aprobado';report.end=new Date().toISOString();stopped=true;clearInterval(timer);await stopWorker();console.log('Ensayo de ocho horas reales terminado');}
 }catch(e){report.status='Fallido';report.error=e.message;report.end=new Date().toISOString();process.exitCode=1;stopped=true;clearInterval(timer);await stopWorker();console.error(e.message);}
 finally{persist();busy=false;}
}
process.on('SIGINT',async()=>{stopped=true;clearInterval(timer);report.interruptedAt=new Date().toISOString();if(report.status!=='Fallido')report.status='Pendiente';persist();await stopWorker();process.exit(130);});
persist();timer=setInterval(step,60000);await step();console.log('Ensayo aislado: mantener equipo encendido durante ocho horas. Puerto reservado 3118.');

