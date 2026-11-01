import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {performance} from 'node:perf_hooks';
import {startAsyncBox} from '../src/async-box.js';

test('RNF-03: worker de datos, gateway disponible bajo carga y 100 consultas / 30 cierres', {timeout:60000},async()=>{
  const dir=mkdtempSync(join(tmpdir(),'nexo-async-')),report={date:new Date().toISOString(),status:'Pendiente',scope:'Gateway HTTP real y SQLite en worker; no incluye renderizado ni impresión'};
  let box;
  try{
    box=await startAsyncBox({path:join(dir,'box.sqlite'),key:'async-test-key',port:0,sync:false});
    const base=`http://127.0.0.1:${box.server.address().port}`;
    assert.ok(box.worker.threadId>0);
    const login=async()=>{const response=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'cajero',password:'Caja2026!'})});assert.equal(response.status,200);await response.json();return response.headers.get('set-cookie').split(';')[0];};
    const cookie=await login();
    const alien=await fetch(base+'/api/status',{headers:{Cookie:cookie,Origin:'http://otro-sitio.invalid'}});assert.equal(alien.status,403);
    const load=Promise.all(Array.from({length:20},login));
    const heartbeats=[];for(let i=0;i<20;i++){const start=performance.now(),response=await fetch(base+'/health-local');assert.equal(response.status,200);assert.equal((await response.json()).storage,'worker-thread');heartbeats.push(performance.now()-start);}
    await load;
    // El procesamiento síncrono de scrypt está en el worker: no impide que
    // el gateway responda mientras su cola de operaciones continúa trabajando.
    assert.ok(Math.max(...heartbeats)<1000);
    const scans=[];for(let i=0;i<100;i++){const start=performance.now(),response=await fetch(base+'/api/products/lookup?code=775000001',{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.equal((await response.json()).barcode,'775000001');scans.push(performance.now()-start);}
    const closes=[];let first;
    for(let i=0;i<30;i++){const start=performance.now(),request={requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000};const response=await fetch(base+'/api/sales',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(request)});assert.equal(response.status,201);const sale=await response.json();if(!first)first={request,sale};closes.push(performance.now()-start);}
    const repeat=await fetch(base+'/api/sales',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(first.request)});assert.equal((await repeat.json()).id,first.sale.id);
    const state=await(await fetch(base+'/api/state',{headers:{Cookie:cookie}})).json();assert.equal(state.sales.length,30);assert.equal(state.queue.length,30);assert.equal(state.products.find(p=>p.id==='775000001').stock,9970);
    scans.sort((a,b)=>a-b);assert.ok(scans[94]<=1000);assert.ok(Math.max(...closes)<=3000);
    report.status='Aprobado';report.workerThread=true;report.heartbeatUnderPasswordLoadMaxMs=Math.max(...heartbeats);report.scanCount=100;report.scanP95Ms=scans[94];report.checkoutCount=30;report.checkoutMaxMs=Math.max(...closes);report.salesPreserved=30;report.retryDidNotDuplicate=true;
  }catch(e){report.status='Fallido';report.error=e.message;throw e;}
  finally{if(box)await box.close();writeFileSync('docs/evidencia-arquitectura-asincrona.json',JSON.stringify(report,null,2));}
});
