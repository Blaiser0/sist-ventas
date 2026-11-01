import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {fetch} from 'undici';
import {prepareBranch,importBox} from '../src/deployment.js';
import {centralServer} from '../src/central.js';
import {trustedAgent} from '../src/tls.js';
import {setupTls} from '../scripts/secure-setup.js';
import {sign} from '../src/db.js';
test('Cadena: diez procesos de caja, dos sucursales, caída total de central y recuperación HTTPS', {timeout:180000},async()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-chain-')),tlsDir=join(root,'tls'),report={date:new Date().toISOString(),status:'Pendiente',physicalMachines:1,boxProcesses:10,branches:2};
 setupTls(tlsDir);const tls={cert:readFileSync(join(tlsDir,'central.crt')),key:readFileSync(join(tlsDir,'central.key'))},centralPath=join(root,'central.sqlite'),key='chain-admin-secret';
 let central=centralServer({path:centralPath,key,port:0,tls}),workers=[];const agent=trustedAgent(join(tlsDir,'ca.crt'));
 const listening=server=>new Promise(r=>server.listening?r():server.once('listening',r));
 const stopCentral=async()=>{if(central){const item=central;central=null;item.server.closeAllConnections();await new Promise(r=>item.server.close(r));item.db.close();}};
 const stopWorker=async worker=>{if(worker.child&&worker.child.exitCode===null)await new Promise(r=>{worker.child.once('exit',r);worker.child.kill();});worker.child=null;};
 async function launch(worker){let error='';worker.child=spawn(process.execPath,['src/local.js','--config',worker.config],{stdio:['ignore','pipe','pipe'],windowsHide:true});worker.child.stderr.on('data',b=>error+=b);await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Caja no inició: '+error)),20000);worker.child.stdout.on('data',b=>{if(String(b).includes('Caja ')){clearTimeout(timer);resolve();}});worker.child.once('exit',()=>{clearTimeout(timer);reject(Error('Caja terminó: '+error));});worker.child.once('error',e=>{clearTimeout(timer);reject(e);});});
  for(let i=0;i<50;i++){try{const response=await fetch(worker.url+'/api/login',{method:'POST',body:JSON.stringify({username:'admin',password:'Admin2026!'})});assert.equal(response.status,200);worker.cookie=response.headers.get('set-cookie').split(';')[0];return;}catch(e){if(i===49)throw e;await new Promise(r=>setTimeout(r,100));}}
 }
 const call=async(worker,path,data)=>{const r=await fetch(worker.url+'/api/'+path,{headers:{Cookie:worker.cookie,'Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});const body=await r.json();assert.ok(r.ok,body.error);return body;};
 async function until(check,ms=20000){const start=performance.now();while(!await check()){if(performance.now()-start>ms)throw Error('Tiempo agotado esperando escenario');await new Promise(r=>setTimeout(r,200));}}
 try{
  await listening(central.server);const port=central.server.address().port,url=`https://127.0.0.1:${port}`;let index=0;
  for(const branch of ['lima-norte','arequipa']){
   const profiles=prepareBranch(central.db,{branch,branchName:branch,count:5,central:url,ca:readFileSync(join(tlsDir,'ca.crt'),'utf8'),output:join(root,'exports',branch),stock:1000,firstPort:33201+index});
   for(const profile of profiles){const installed=importBox(profile.path,{root:join(root,'devices'),configDir:join(root,'config')}),config=JSON.parse(readFileSync(installed.config,'utf8')),bundle=JSON.parse(readFileSync(profile.path,'utf8'));workers.push({config:installed.config,url:`http://127.0.0.1:${config.port}`,device:profile.device,branch,credential:bundle.credential,database:installed.database});index++;}
  }
  assert.equal(new Set(workers.map(w=>w.database)).size,10);assert.equal(new Set(workers.map(w=>w.credential)).size,10);
  await Promise.all(workers.map(launch));
  const saleInput=()=>({requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000});
  await Promise.all(workers.map(w=>call(w,'sales',saleInput())));await until(()=>central.db.prepare('SELECT count(*) n FROM sales').get().n===10);
  await stopCentral();await until(async()=>{const states=await Promise.all(workers.map(w=>call(w,'status')));return states.every(s=>!s.sync.connected);});
  const offline=await Promise.all(workers.flatMap(w=>Array.from({length:10},()=>call(w,'sales',saleInput()).then(s=>({id:s.id,device:s.device,branch:s.branch})))));assert.equal(new Set(offline.map(s=>s.id)).size,100);assert.equal(offline.length,100);
  for(const w of workers){const state=await call(w,'state');assert.equal(state.queue.length,10);assert.equal(state.sales.length,11);assert.ok(state.sales.every(s=>s.branch===w.branch&&s.device===w.device));}
  await stopWorker(workers[0]);await launch(workers[0]);const recovered=await call(workers[0],'state');assert.equal(recovered.queue.length,10);assert.equal(recovered.sales.length,11);
  central=centralServer({path:centralPath,key,port,tls});await listening(central.server);const restored=performance.now();
  await until(async()=>{if(central.db.prepare('SELECT count(*) n FROM sales').get().n!==110)return false;return(await Promise.all(workers.map(w=>call(w,'state')))).every(s=>s.queue.length===0);});
  report.recoveryMs=performance.now()-restored;assert.ok(report.recoveryMs<300000);
  const states=await Promise.all(workers.map(w=>call(w,'state')));
  const repeats=await Promise.all(workers.map(async(w,i)=>{const {signature,status,...payload}=states[i].sales[0];const r=await fetch(url+'/sales',{dispatcher:agent,method:'POST',headers:{Authorization:`Bearer ${w.credential}`,'Content-Type':'application/json'},body:JSON.stringify({payload,signature})});assert.equal(r.status,200);assert.equal((await r.json()).duplicate,true);return payload;}));
  const {signature,status,...other}=states[1].sales[0];const impersonation=await fetch(url+'/sales',{dispatcher:agent,method:'POST',headers:{Authorization:`Bearer ${workers[0].credential}`,'Content-Type':'application/json'},body:JSON.stringify({payload:other,signature})});assert.equal(impersonation.status,401);
  const forged={...repeats[0],id:crypto.randomUUID(),branch:'otra-sucursal'},wrongBranch=await fetch(url+'/sales',{dispatcher:agent,method:'POST',headers:{Authorization:`Bearer ${workers[0].credential}`,'Content-Type':'application/json'},body:JSON.stringify({payload:forged,signature:sign(forged,workers[0].credential)})});assert.equal(wrongBranch.status,409);
  const own=await call(workers[0],'central');assert.equal(own.scope,'caja');assert.equal(own.sales.length,11);assert.ok(own.sales.every(s=>s.device===workers[0].device));
  assert.equal(central.db.prepare('SELECT count(*) n FROM sales').get().n,110);assert.equal(central.db.prepare('SELECT count(DISTINCT id) n FROM sales').get().n,110);
  for(const w of workers)assert.equal(central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get(w.device,'775000001').quantity,989);
  report.status='Aprobado';report.offlineSales=100;report.onlineSales=10;report.centralSales=110;report.uniqueSales=110;report.independentDatabases=10;report.distinctCredentials=10;report.restartedBoxPreserved=true;report.crossDeviceCredentialRejected=true;report.wrongBranchRejected=true;report.retriesDoNotDuplicate=true;
 }catch(e){report.status='Fallido';report.error=e.message;throw e;}
 finally{await Promise.allSettled(workers.map(stopWorker));await agent.close();await stopCentral();writeFileSync('docs/evidencia-cadena.json',JSON.stringify(report,null,2));}
});
