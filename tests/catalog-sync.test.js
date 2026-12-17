import {test} from 'node:test';
import assert from 'node:assert/strict';
import {centralServer} from '../src/central.js';
import {localServer} from '../src/local.js';
import {saveLocalProduct,receiveCatalogEvent} from '../src/catalog-sync.js';
import {saveSale} from '../src/domain.js';
import {audit,transaction,sign} from '../src/db.js';
import {createSharedUser,userFeed,applyUserFeed} from '../src/shared-users.js';
import {allocateStock} from '../src/cashier-stock.js';
const key='catalog-test-device-key',listen=s=>new Promise(r=>s.listening?r():s.once('listening',r));
const close=s=>new Promise(r=>s.close(r));
const product=(extra={})=>({barcode:'NUEVO-123',name:'Producto nuevo',category:'Pruebas',price:500,active:1,stock:100,...extra});
const saleInput=(id,quantity=1)=>({requestId:crypto.randomUUID(),items:[{productId:id,quantity}],cash:10000});
async function fixture(){const central=centralServer({path:':memory:',key,port:0});await listen(central.server);const box=localServer({path:':memory:',device:'caja-01',key,port:0,sync:false,central:`http://127.0.0.1:${central.server.address().port}`});await listen(box.server);return {central,box,admin:box.db.prepare("SELECT * FROM users WHERE username='admin'").get(),cashier:box.db.prepare("SELECT * FROM users WHERE username='cajero'").get(),async done(){box.engine.stop();await close(box.server);box.db.close();await close(central.server);central.db.close();}};}
function oldProduct(db,input,actor){const id=crypto.randomUUID();transaction(db,()=>{db.prepare('INSERT OR IGNORE INTO categories VALUES (?)').run(input.category);db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?)').run(id,input.barcode,input.name,input.category,input.price,input.active);db.prepare('INSERT INTO stocks VALUES (?,?,?)').run('caja-01',id,input.stock);audit(db,actor.username,'producto_actualizado',{id,old:0,stock:input.stock});});return id;}

test('Crear por API, vender offline y sincronizar catálogo antes de venta sin duplicar stock',async()=>{
 const f=await fixture();try{
  const base=`http://127.0.0.1:${f.box.server.address().port}/api/`,login=await fetch(base+'login',{method:'POST',body:JSON.stringify({username:'admin',password:'Admin2026!'})}),cookie=login.headers.get('set-cookie').split(';')[0];
  const response=await fetch(base+'products',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(product())});assert.equal(response.status,200);const created=await response.json();
  const saved=saveSale(f.box.db,'caja-01',f.cashier,saleInput(created.id,2),key);assert.equal(f.central.db.prepare('SELECT id FROM products WHERE id=?').get(created.id),undefined);
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',created.id).quantity,98);assert.equal(f.central.db.prepare('SELECT id FROM sales WHERE id=?').get(saved.id).id,saved.id);assert.equal(f.box.db.prepare('SELECT status FROM sales WHERE id=?').get(saved.id).status,'sincronizada');
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',created.id).quantity,98);assert.equal(f.central.db.prepare('SELECT count(*) n FROM sales').get().n,1);
 }finally{await f.done();}
});
test('Pérdida del acuse del catálogo: reintento idempotente y venta retenida hasta confirmación',async()=>{
 const f=await fixture();try{
  const created=saveLocalProduct(f.box.db,'caja-01',f.admin,product(),key),sale=saveSale(f.box.db,'caja-01',f.cashier,saleInput(created.id,2),key),request=f.box.engine.request.bind(f.box.engine);let lost=true;
  f.box.engine.request=async(path,options)=>{const result=await request(path,options);if(path==='/catalog/events'&&lost){lost=false;throw Error('Acuse perdido después del commit');}return result;};
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT count(*) n FROM sales').get().n,0);assert.equal(f.box.db.prepare('SELECT count(*) n FROM outbox').get().n,1);
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',created.id).quantity,98);assert.equal(f.central.db.prepare('SELECT id FROM sales WHERE id=?').get(sale.id).id,sale.id);
 }finally{await f.done();}
});
test('Recupera conflicto anterior por producto desconocido conservando UUID, firma y venta original',async()=>{
 const f=await fixture();try{
  const id=oldProduct(f.box.db,product(),f.admin),sale=saveSale(f.box.db,'caja-01',f.cashier,saleInput(id,2),key),before=f.box.db.prepare('SELECT payload,signature FROM sales WHERE id=?').get(sale.id);
  f.box.db.prepare("UPDATE sales SET status='conflicto' WHERE id=?").run(sale.id);f.box.db.prepare("UPDATE outbox SET attempts=3,next_at=?,last_error='producto desconocido'").run(Date.now()+30000);
  await f.box.engine.tick(true);assert.deepEqual(f.box.db.prepare('SELECT payload,signature FROM sales WHERE id=?').get(sale.id),before);assert.equal(f.box.db.prepare('SELECT status FROM sales WHERE id=?').get(sale.id).status,'sincronizada');assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',id).quantity,98);
 }finally{await f.done();}
});
test('Recupera catálogo anterior aunque se edite antes del primer ciclo y aplica ajustes negativos una sola vez',async()=>{
 const f=await fixture();try{
  const id=oldProduct(f.box.db,product(),f.admin);saveSale(f.box.db,'caja-01',f.cashier,saleInput(id,2),key);saveLocalProduct(f.box.db,'caja-01',f.admin,product({id,name:'Nombre actualizado',price:700,stock:150}),key);
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT price FROM products WHERE id=?').get(id).price,700);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',id).quantity,150);
  saveLocalProduct(f.box.db,'caja-01',f.admin,product({id,name:'Nombre actualizado',price:700,stock:140}),key);await f.box.engine.tick(true);await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',id).quantity,140);
 }finally{await f.done();}
});
test('Stock por cajero: publica producto antes de asignación y descuenta solo el inventario del propietario',async()=>{
 const f=await fixture();try{
  f.central.db.prepare("UPDATE users SET role='superadmin' WHERE username='admin'").run();f.central.db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1')").run();const sa=f.central.db.prepare("SELECT * FROM users WHERE username='admin'").get(),manager=createSharedUser(f.central.db,{account:{name:'Jefe',username:'jefe',role:'administrador',password:'Persona2026!'}},sa),cashier=createSharedUser(f.central.db,{account:{name:'Liz',username:'liz',role:'cajero',password:'Persona2026!'}},manager);
  applyUserFeed(f.box.db,userFeed(f.central.db,'caja-01',key),'caja-01',key);const created=saveLocalProduct(f.box.db,'caja-01',manager,product({stock:10}),key);allocateStock(f.box.db,'caja-01',manager,{userId:cashier.id,productId:created.id,quantity:5},key);saveSale(f.box.db,'caja-01',cashier,saleInput(created.id,2),key);
  await f.box.engine.tick(true);assert.equal(f.central.db.prepare('SELECT quantity FROM cashier_stocks WHERE device=? AND owner=? AND product_id=?').get('caja-01',cashier.id,created.id).quantity,3);assert.equal(f.central.db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get('caja-01',created.id).quantity,5);assert.equal(f.box.db.prepare('SELECT count(*) n FROM outbox').get().n,0);
 }finally{await f.done();}
});
test('Firma inválida, código duplicado y catálogo concurrente no sobrescriben productos ni bloquean ventas ajenas',async()=>{
 const f=await fixture();try{
  const existing='producto-de-otra-caja';f.central.db.prepare("INSERT INTO categories VALUES ('Pruebas')").run();f.central.db.prepare('INSERT INTO products VALUES (?,?,?,?,?,1)').run(existing,'NUEVO-123','Original','Pruebas',500);
  const created=saveLocalProduct(f.box.db,'caja-01',f.admin,product(),key),event=f.box.db.prepare('SELECT * FROM catalog_events').get();assert.throws(()=>receiveCatalogEvent(f.central.db,{payload:JSON.parse(event.payload),signature:'0'.repeat(64)},key),/firma/);
  saveSale(f.box.db,'caja-01',f.cashier,saleInput(created.id),key);const other=saveSale(f.box.db,'caja-01',f.cashier,saleInput('775000001'),key);await f.box.engine.tick(true);
  assert.equal(f.box.db.prepare('SELECT status FROM catalog_events WHERE id=?').get(event.id).status,'conflicto');assert.equal(f.central.db.prepare('SELECT name FROM products WHERE id=?').get(existing).name,'Original');assert.equal(f.central.db.prepare('SELECT id FROM products WHERE id=?').get(created.id),undefined);assert.ok(f.central.db.prepare('SELECT id FROM sales WHERE id=?').get(other.id));assert.equal(f.box.db.prepare('SELECT count(*) n FROM outbox').get().n,1);
  const changed=saveLocalProduct(f.box.db,'caja-01',f.admin,product({id:'775000002',barcode:'775000002',name:'Leche local',category:'Lácteos',price:500,stock:10000}),key);f.central.db.prepare("UPDATE products SET name='Leche central' WHERE id='775000002'").run();await f.box.engine.tick(true);assert.equal(f.central.db.prepare("SELECT name FROM products WHERE id='775000002'").get().name,'Leche central');
 }finally{await f.done();}
});
