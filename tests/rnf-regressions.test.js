import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {performance} from 'node:perf_hooks';
import {spawn} from 'node:child_process';
import {checkout,pendingCheckout} from '../public/checkout.js';
import {openDb,secret} from '../src/db.js';
import {saveSale,sales} from '../src/domain.js';
import {localServer} from '../src/local.js';
import {centralServer} from '../src/central.js';
import {SyncEngine} from '../src/sync.js';
const root=mkdtempSync(join(tmpdir(),'nexo-rnf-')),key='regression-secret',input={items:[{productId:'775000001',quantity:1}],cash:1000};
const listen=s=>new Promise(r=>s.listening?r():s.once('listening',r));
const close=s=>new Promise(r=>s.close(r));
const evidence={date:new Date().toISOString(),tests:[]};
function check(name,fn){test(name,async()=>{const start=performance.now();try{await fn();evidence.tests.push({name,status:'Aprobado',ms:performance.now()-start});}catch(e){evidence.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-correcciones-rnf.json',JSON.stringify(evidence,null,2));}});}
check('Cobro idempotente persiste tras reapertura y rechaza contenido diferente',()=>{
 const path=join(root,'idempotent.sqlite');let db=openDb(path),u=db.prepare("SELECT * FROM users WHERE username='admin'").get();const request={...input,requestId:crypto.randomUUID()},first=saveSale(db,'caja-01',u,request,key);db.close();db=openDb(path);const second=saveSale(db,'caja-01',u,request,key);assert.equal(first.id,second.id);assert.equal(sales(db,key).length,1);assert.throws(()=>saveSale(db,'caja-01',u,{...request,cash:2000},key),/contenido diferente/);assert.equal(db.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,9999);db.close();
});
check('Tablas confirmadas inmutables y detección de movimientos alterados',()=>{
 const db=openDb(':memory:'),u=db.prepare("SELECT * FROM users WHERE username='admin'").get(),p=saveSale(db,'caja-01',u,input,key);
 assert.throws(()=>db.prepare('UPDATE payments SET amount=1 WHERE sale_id=?').run(p.id),/inmutable/);assert.throws(()=>db.prepare('DELETE FROM sale_items WHERE sale_id=?').run(p.id),/inmutable/);assert.throws(()=>db.prepare('DELETE FROM audit').run(),/inmutable/);
 db.prepare('UPDATE movements SET delta=-2 WHERE sale_id=?').run(p.id);assert.throws(()=>sales(db,key),/alterado/);db.close();
});
check('Pérdida HTTP local después del commit: reintento conserva una sola venta',async()=>{
 const local=localServer({path:join(root,'http.sqlite'),port:0,key,sync:false});await listen(local.server);const base=`http://127.0.0.1:${local.server.address().port}`;let drop=true;
 const proxy=createServer(async(req,res)=>{let text='';for await(const c of req)text+=c;const response=await fetch(base+req.url,{method:req.method,headers:{Cookie:req.headers.cookie||'','Content-Type':'application/json'},body:text||undefined});const data=await response.text();if(drop){drop=false;req.socket.destroy();return;}res.writeHead(response.status,{'Content-Type':'application/json'});res.end(data);});proxy.listen(0,'127.0.0.1');await listen(proxy);
 try{const login=await fetch(base+'/api/login',{method:'POST',body:JSON.stringify({username:'cajero',password:'Caja2026!'})}),cookie=login.headers.get('set-cookie').split(';')[0];const request={...input,requestId:crypto.randomUUID()},options={method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(request)},url=`http://127.0.0.1:${proxy.address().port}/api/sales`;
 await assert.rejects(fetch(url,options));assert.equal(sales(local.db,key).length,1);const result=await fetch(url,options);assert.equal(result.status,201);assert.equal((await result.json()).id,sales(local.db,key)[0].id);assert.equal(sales(local.db,key).length,1);
 }finally{await close(proxy);await close(local.server);local.db.close();}
});
check('Motor continuo: caída real del listener y recuperación automática de 100 ventas',async()=>{
 const db=openDb(join(root,'continuous.sqlite')),u=db.prepare("SELECT * FROM users WHERE username='admin'").get();let central=centralServer({path:join(root,'continuous-central.sqlite'),key,port:0});await listen(central.server);const port=central.server.address().port;await close(central.server);central.db.close();const engine=new SyncEngine(db,`http://127.0.0.1:${port}`,key);engine.start();
 try{await new Promise(r=>setTimeout(r,150));for(let i=0;i<100;i++)saveSale(db,'caja-01',u,input,key);assert.equal(engine.state.connected,false);central=centralServer({path:join(root,'continuous-central.sqlite'),key,port});await listen(central.server);const start=performance.now();while(db.prepare('SELECT count(*) n FROM outbox').get().n&&performance.now()-start<15000)await new Promise(r=>setTimeout(r,50));assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,0);assert.equal(sales(central.db,key).length,100);evidence.continuousRecoveryMs=performance.now()-start;assert.ok(evidence.continuousRecoveryMs<300000);}
 finally{engine.stop();await close(central.server);central.db.close();db.close();}
});
check('HTTP: 100 consultas de estado y 30 cierres persistentes con historial',async()=>{
 const local=localServer({path:join(root,'perf.sqlite'),port:0,key,sync:false});await listen(local.server);const base=`http://127.0.0.1:${local.server.address().port}`;
 try{const login=await fetch(base+'/api/login',{method:'POST',body:JSON.stringify({username:'cajero',password:'Caja2026!'})}),cookie=login.headers.get('set-cookie').split(';')[0],times=[],closing=[];
 for(let i=0;i<100;i++){const start=performance.now(),r=await fetch(base+'/api/status',{headers:{Cookie:cookie}});assert.equal(r.status,200);await r.json();times.push(performance.now()-start);}
 for(let i=0;i<30;i++){const start=performance.now(),r=await fetch(base+'/api/sales',{method:'POST',headers:{Cookie:cookie},body:JSON.stringify({...input,requestId:crypto.randomUUID()})});assert.equal(r.status,201);await r.json();closing.push(performance.now()-start);}
 times.sort((a,b)=>a-b);evidence.httpPerformance={queries:100,p95ms:times[94],closings:30,maxCloseMs:Math.max(...closing),scope:'API HTTP y SQLite; no incluye renderizado del navegador ni impresión'};assert.ok(times[94]<1000);assert.ok(Math.max(...closing)<3000);
 }finally{await close(local.server);local.db.close();}
});
check('Windows DPAPI: clave recuperable sin archivo de clave en claro',()=>{
 if(process.platform!=='win32'){evidence.dpapi='No ejecutado: requiere Windows';return;}
 const dir=join(root,'keys'),a=secret(dir),b=secret(dir);assert.equal(a,b);assert.ok(existsSync(join(dir,'hmac.dpapi')));assert.ok(!existsSync(join(dir,'demo-hmac.key')));assert.ok(!readFileSync(join(dir,'hmac.dpapi'),'utf8').includes(a));evidence.dpapi='Protección y recuperación verificadas bajo el usuario Windows actual';
});
check('Cliente conserva intento tras respuesta perdida y lo recupera sin duplicar',async()=>{
 const previous=globalThis.localStorage,storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const db=openDb(':memory:'),user=db.prepare("SELECT * FROM users WHERE username='admin'").get(),state={device:'caja-01',user};let lose=true;
 const api=async(path,data)=>{const result=saveSale(db,state.device,user,data,key);if(lose){lose=false;throw Error('Respuesta perdida');}return result;};
 try{await assert.rejects(checkout(api,input,state));const stored=pendingCheckout(state);assert.ok(stored.requestId);assert.equal(sales(db,key).length,1);await assert.rejects(checkout(api,{...input,cash:2000},state),/Recuperar cobro/);const recovered=await checkout(api,JSON.parse(JSON.stringify(stored.data)),state);assert.equal(recovered.id,sales(db,key)[0].id);assert.equal(sales(db,key).length,1);assert.equal(pendingCheckout(state),null);}
 finally{db.close();if(previous===undefined)delete globalThis.localStorage;else globalThis.localStorage=previous;}
});
check('Caja de ensayo: reinicio real conserva venta y no activa sincronización',async()=>{
 const path=join(root,'worker.sqlite');let child;
 async function launch(){child=spawn(process.execPath,['scripts/soak-worker.js'],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,POS_SOAK_DB:path}});await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Worker no inició')),10000);child.stdout.on('data',b=>{if(String(b).includes('SOAK_READY')){clearTimeout(t);resolve();}});child.once('exit',()=>{clearTimeout(t);reject(Error('Worker terminó antes de iniciar'));});child.once('error',e=>{clearTimeout(t);reject(e);});});}
 async function stop(){if(child&&child.exitCode===null)await new Promise(r=>{child.once('exit',r);child.kill();});child=null;}
 async function login(){const r=await fetch('http://127.0.0.1:3118/api/login',{method:'POST',body:JSON.stringify({username:'admin',password:'Admin2026!'})});return r.headers.get('set-cookie').split(';')[0];}
 try{await launch();let cookie=await login();const response=await fetch('http://127.0.0.1:3118/api/sales',{method:'POST',headers:{Cookie:cookie},body:JSON.stringify({...input,requestId:crypto.randomUUID()})});assert.equal(response.status,201);const sale=await response.json();await stop();await launch();cookie=await login();const state=await(await fetch('http://127.0.0.1:3118/api/state',{headers:{Cookie:cookie}})).json();assert.equal(state.sales[0].id,sale.id);assert.equal(state.queue.length,1);assert.equal(state.sync.lastSuccess,null);}finally{await stop();}
});
