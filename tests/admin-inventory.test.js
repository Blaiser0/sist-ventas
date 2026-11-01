import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openDb,sign} from '../src/db.js';
import {captureInventory,receiveInventory,reportedInventory,inventoryForAdmin} from '../src/inventory.js';
import {centralServer} from '../src/central.js';
import {localServer} from '../src/local.js';

const key='inventory-test-key',management={username:'admin',password:'Admin2026!'};
const listen=s=>new Promise(r=>s.listening?r():s.once('listening',r));
const close=s=>new Promise(r=>s.close(r));
test('Inventarios reales separados, firma, secuencia y conciliación sin sobrescribir central',()=>{
 const central=openDb(':memory:'),a=openDb(':memory:'),b=openDb(':memory:');
 try{
  assert.equal(reportedInventory(central).boxes.length,0);
  a.prepare("UPDATE stocks SET quantity=17 WHERE device='caja-01' AND product_id='775000001'").run();
  b.prepare("UPDATE stocks SET quantity=9 WHERE device='caja-02' AND product_id='775000001'").run();
  const original=central.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity;
  const pa=captureInventory(a,'caja-01',{advance:true}),pb=captureInventory(b,'caja-02',{advance:true});
  const envelope=p=>({payload:p,signature:sign(p,key)});
  receiveInventory(central,envelope(pa),key);receiveInventory(central,envelope(pb),key);
  const report=reportedInventory(central,{keyForDevice:()=>key});
  assert.deepEqual(report.boxes.map(x=>x.products.find(p=>p.id==='775000001').stock),[17,9]);
  assert.equal(report.boxes[0].products.find(p=>p.id==='775000001').difference,17-original);
  assert.equal(central.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,original);
  assert.equal(receiveInventory(central,envelope(pa),key).duplicate,true);
  assert.throws(()=>receiveInventory(central,{payload:{...pa,pendingSales:99},signature:sign(pa,key)},key),/firma/);
  assert.throws(()=>receiveInventory(central,envelope({...pa,pendingSales:1}),key),/reutilizada/);
  receiveInventory(central,envelope(captureInventory(a,'caja-01',{advance:true})),key);
  assert.throws(()=>receiveInventory(central,envelope(pa),key),/antiguo/);
 }finally{for(const db of [central,a,b])db.close();}
});
test('Sin conexión conserva último reporte remoto y consulta stock local actual por administrador',async()=>{
 const db=openDb(':memory:');
 try{
  const remote={...captureInventory(db,'caja-02'),source:'central',receivedAt:'2026-01-01T00:00:00.000Z'};
  let online=true;const engine={request:async()=>{if(!online)throw Error('Sin red');return {scope:'cadena',boxes:[remote],unreportedRegisters:0};}};
  await inventoryForAdmin(db,engine,'caja-01','admin-a');online=false;
  db.prepare("UPDATE stocks SET quantity=3 WHERE device='caja-01' AND product_id='775000001'").run();
  const cached=await inventoryForAdmin(db,engine,'caja-01','admin-a');assert.equal(cached.connected,false);assert.equal(cached.cached,true);
  assert.equal(cached.boxes[0].products.find(p=>p.id==='775000001').stock,3);assert.equal(cached.boxes[1].receivedAt,remote.receivedAt);
  assert.equal((await inventoryForAdmin(db,engine,'caja-01','admin-b')).boxes.length,1);
 }finally{db.close();}
});
test('API: sincroniza existencias y último cajero; exige administrador para consultar otras cajas',async()=>{
 const central=centralServer({path:':memory:',key,port:0});await listen(central.server);
 const deviceKey='individual-inventory-key';central.db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run('caja-01',deviceKey);
 const box=localServer({path:':memory:',key:deviceKey,device:'caja-01',port:0,central:`http://127.0.0.1:${central.server.address().port}`,sync:false});await listen(box.server);
 const base=`http://127.0.0.1:${box.server.address().port}/api/`;
 const login=async(username,password)=>{const r=await fetch(base+'login',{method:'POST',body:JSON.stringify({username,password})});assert.equal(r.status,200);return r.headers.get('set-cookie').split(';')[0];};
 const get=(cookie,input)=>fetch(base+'inventory',{headers:{Cookie:cookie},...(input?{method:'POST',body:JSON.stringify(input)}:{})});
 try{
  const cashier=await login('cajero','Caja2026!');assert.equal((await get(cashier)).status,400);
  const admin=await login('admin','Admin2026!');assert.equal((await box.engine.syncInventory()).accepted,true);
  const limited=await (await get(admin)).json();assert.equal(limited.scope,'caja');assert.equal(limited.boxes[0].lastCashier.username,'cajero');
  const full=await (await get(admin,{management})).json();assert.equal(full.scope,'cadena');
  assert.equal((await get(admin,{management:{username:'admin',password:'incorrecta'}})).status,403);
  assert.equal(central.db.prepare('SELECT count(*) n FROM inventory_reports').get().n,1);
  const asset=await fetch(base.replace('/api/','/inventory.js'));assert.equal(asset.status,200);
 }finally{box.engine.stop();await close(box.server);box.db.close();await close(central.server);central.db.close();}
});
