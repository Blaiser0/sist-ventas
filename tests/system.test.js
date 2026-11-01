import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { createServer } from 'node:http';
import { openDb,sign,verify,checkPassword } from '../src/db.js';
import { saveSale,receiveSale,sales } from '../src/domain.js';
import { centralServer } from '../src/central.js';
import { localServer } from '../src/local.js';
import { SyncEngine } from '../src/sync.js';
const key='test-key-not-for-production',root=mkdtempSync(join(tmpdir(),'nexo-')),evidence={date:new Date().toISOString(),node:process.version,tests:[],limitations:['No representa una prueba continua de 8 horas','Sin participantes de usabilidad','Cifrado/TLS verificados por la suite encryption-tls; ver evidencia separada']};
const user=db=>db.prepare("SELECT * FROM users WHERE username='admin'").get();
const input={items:[{productId:'775000001',quantity:1}],cash:1000};
const listen=s=>new Promise(resolve=>s.listening?resolve():s.once('listening',resolve));
const close=s=>new Promise((resolve,reject)=>s.close(e=>e?reject(e):resolve()));
function measured(name,fn){test(name,async()=>{const start=performance.now();try{await fn();evidence.tests.push({name,status:'Aprobado',ms:performance.now()-start});}catch(e){evidence.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-tests.json',JSON.stringify(evidence,null,2));}});}
measured('Venta offline, stock, importes, comprobante y persistencia después de reiniciar',()=>{
 const path=join(root,'persist.sqlite');let db=openDb(path);const p=saveSale(db,'caja-01',user(db),input,key);assert.equal(p.total,480);assert.equal(p.change,520);assert.equal(db.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,9999);db.close();db=openDb(path);assert.equal(sales(db)[0].id,p.id);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,1);db.close();
});
measured('Validaciones, roles y rollback de transacciones incompletas',()=>{
 const db=openDb(join(root,'atomic.sqlite')),u=user(db);for(const data of [{...input,cash:0},{...input,items:[{productId:'775000001',quantity:-1}]},{...input,items:[{productId:'775000001',quantity:1},{productId:'775000001',quantity:1}]}])assert.throws(()=>saveSale(db,'caja-01',u,data,key));assert.equal(sales(db).length,0);assert.equal(db.prepare('SELECT count(*) n FROM movements').get().n,0);assert.equal(db.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,10000);assert.throws(()=>saveSale(db,'caja-01',{...u,role:'cajero'},{...input,discount:1},key));assert.ok(checkPassword('Admin2026!',u.password));assert.ok(!checkPassword('incorrecta',u.password));db.close();
});
measured('Firma HMAC, venta inmutable, idempotencia y pérdida de respuesta',()=>{
 const db=openDb(join(root,'source.sqlite')),central=openDb(join(root,'receive.sqlite'));const p=saveSale(db,'caja-01',user(db),input,key),body={payload:p,signature:sign(p,key)};
 // La primera recepción se confirma en SQLite; el cliente descarta su respuesta.
 receiveSale(central,body,key);assert.equal(receiveSale(central,body,key).duplicate,true);assert.equal(sales(central).length,1);assert.equal(central.prepare('SELECT count(*) n FROM movements').get().n,1);
 assert.throws(()=>receiveSale(central,{...body,payload:{...p,total:1}},key));assert.throws(()=>db.prepare("UPDATE sales SET payload='{}'").run());assert.ok(verify(p,body.signature,key));db.close();central.close();
});
measured('Central detenida realmente, reintento persistente, 100 ventas y recuperación automática',async()=>{
 const db=openDb(join(root,'recovery.sqlite'));let central=centralServer({path:join(root,'central.sqlite'),key,port:0});await listen(central.server);const port=central.server.address().port;await close(central.server);central.db.close();
 for(let i=0;i<100;i++)saveSale(db,'caja-01',user(db),input,key);
 let engine=new SyncEngine(db,`http://127.0.0.1:${port}`,key);await engine.tick();assert.equal(engine.state.connected,false);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,100);
 db.close();const reopened=openDb(join(root,'recovery.sqlite'));engine=new SyncEngine(reopened,`http://127.0.0.1:${port}`,key);
 central=centralServer({path:join(root,'central.sqlite'),key,port});await listen(central.server);const start=performance.now();engine.start();
 try{while(reopened.prepare('SELECT count(*) n FROM outbox').get().n && performance.now()-start<20000)await new Promise(r=>setTimeout(r,50));const elapsed=performance.now()-start;assert.equal(reopened.prepare('SELECT count(*) n FROM outbox').get().n,0);assert.equal(sales(central.db).length,100);assert.equal(new Set(sales(central.db).map(s=>s.id)).size,100);assert.ok(elapsed<300000);await engine.tick(true);assert.equal(sales(central.db).length,100);evidence.recovery={sales:100,unique:100,elapsedMs:elapsed};}
 finally{engine.stop();await close(central.server);central.db.close();reopened.close();}
});
measured('Conflicto de inventario no elimina la cola ni guarda ventas parciales',async()=>{
 const db=openDb(join(root,'conflict.sqlite')),central=centralServer({path:join(root,'conflict-central.sqlite'),key,port:0});await listen(central.server);
 central.db.prepare("UPDATE stocks SET quantity=0 WHERE device='caja-01' AND product_id='775000001'").run();saveSale(db,'caja-01',user(db),input,key);const engine=new SyncEngine(db,`http://127.0.0.1:${central.server.address().port}`,key);
 try{await engine.tick(true);assert.equal(sales(db)[0].status,'conflicto');assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,1);assert.equal(sales(central.db).length,0);assert.equal(central.db.prepare('SELECT count(*) n FROM movements').get().n,0);}finally{await close(central.server);central.db.close();db.close();}
});
measured('Fallo de transporte después del commit central y backoff sin duplicación',async()=>{
 const db=openDb(join(root,'loss.sqlite')),central=openDb(join(root,'loss-central.sqlite'));saveSale(db,'caja-01',user(db),input,key);let drop=true;
 const server=createServer(async(req,res)=>{if(req.url==='/health'){res.end('{"ok":true}');return;}let text='';for await(const c of req)text+=c;const result=receiveSale(central,JSON.parse(text),key);if(drop){drop=false;req.socket.destroy();return;}res.setHeader('Content-Type','application/json');res.end(JSON.stringify(result));});server.listen(0,'127.0.0.1');await listen(server);const engine=new SyncEngine(db,`http://127.0.0.1:${server.address().port}`,key);
 try{await engine.tick();const row=db.prepare('SELECT * FROM outbox').get();assert.equal(row.attempts,1);assert.ok(row.next_at>Date.now());assert.equal(sales(central).length,1);await engine.tick(true);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,0);assert.equal(sales(central).length,1);}finally{await close(server);central.close();db.close();}
});
measured('Dos cajas con archivos independientes y stock reservado por caja',()=>{
 const a=openDb(join(root,'a.sqlite')),b=openDb(join(root,'b.sqlite')),c=openDb(join(root,'c.sqlite'));for(const [db,device] of [[a,'caja-01'],[b,'caja-02']]){const p=saveSale(db,device,user(db),input,key);receiveSale(c,{payload:p,signature:sign(p,key)},key);}assert.equal(sales(a).length,1);assert.equal(sales(b).length,1);assert.equal(sales(c).length,2);for(const db of[a,b,c])db.close();
});
measured('Rendimiento: 100 búsquedas de código y 30 cierres ACID',()=>{
 const db=openDb(join(root,'perf.sqlite')),u=user(db),scans=[],checkout=[];for(let i=0;i<100;i++){const t=performance.now();assert.ok(db.prepare('SELECT * FROM products WHERE barcode=?').get('775000001'));scans.push(performance.now()-t);}for(let i=0;i<30;i++){const t=performance.now();saveSale(db,'caja-01',u,input,key);checkout.push(performance.now()-t);}scans.sort((a,b)=>a-b);const p95=scans[94],maxClose=Math.max(...checkout);assert.ok(p95<=1000);assert.ok(maxClose<=3000);evidence.performance={scanCount:100,p95ms:p95,checkoutCount:30,maxCheckoutMs:maxClose,scope:'Operaciones de dominio SQLite, catálogo de 12 productos, sin medir interacción UI'};db.close();
});
measured('Flujo HTTP completo: autenticación, permisos, venta offline e historial',async()=>{
 const local=localServer({path:join(root,'api.sqlite'),port:0,key,sync:false});await listen(local.server);const base=`http://127.0.0.1:${local.server.address().port}`,call=(path,options={})=>fetch(base+'/api/'+path,options);
 try{assert.equal((await call('state')).status,401);let r=await call('login',{method:'POST',body:JSON.stringify({username:'cajero',password:'Caja2026!'})});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0],headers={Cookie:cookie,'Content-Type':'application/json'};assert.equal((await call('products',{method:'POST',headers,body:'{}'})).status,400);r=await call('sales',{method:'POST',headers,body:JSON.stringify({...input,requestId:crypto.randomUUID()})});assert.equal(r.status,201);const sale=await r.json();r=await call('state',{headers});const state=await r.json();assert.equal(state.sales[0].id,sale.id);assert.equal(state.queue.length,1);assert.equal(state.users.length,0);assert.equal((await fetch(base)).status,200);await call('logout',{method:'POST',headers,body:'{}'});assert.equal((await call('state',{headers})).status,401);}finally{await close(local.server);local.db.close();}
});
