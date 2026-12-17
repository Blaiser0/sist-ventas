import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {openDb,sign} from '../src/db.js';
import {createSharedUser,userFeed,applyUserFeed} from '../src/shared-users.js';
import {changeSharedUser,changeLocalUser} from '../src/user-management.js';
import {allocateStock,receiveAllocation,cashierCatalog} from '../src/cashier-stock.js';
import {saveSale,receiveSale} from '../src/domain.js';
import {centralServer} from '../src/central.js';
import {localServer} from '../src/local.js';
import {panelUsers,scopeSummary} from '../src/panel-scope.js';
import {centralSummary} from '../src/central-summary.js';

const key='superadmin-independent-stock-key';
test('Activación de SuperAdmin conserva contraseña, ventas firmadas, pendientes y reserva de stock',()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-superadmin-migration-')),path=join(root,'central.sqlite');let db=openDb(path);
 const actor=db.prepare("SELECT * FROM users WHERE username='admin'").get(),cashier=db.prepare("SELECT * FROM users WHERE username='cajero'").get();
 const sale=saveSale(db,'caja-01',cashier,{items:[{productId:'775000001',quantity:1}],cash:1000},key),before=db.prepare('SELECT * FROM stocks ORDER BY device,product_id').all(),signature=db.prepare('SELECT signature FROM sales WHERE id=?').get(sale.id).signature;db.close();
 execFileSync(process.execPath,['scripts/superadmin.js','--username','admin','--database',path],{windowsHide:true});db=openDb(path);
 try{const user=db.prepare("SELECT * FROM users WHERE username='admin'").get();assert.equal(user.role,'superadmin');assert.equal(user.password,actor.password);assert.deepEqual(db.prepare('SELECT * FROM stocks ORDER BY device,product_id').all(),before);assert.equal(db.prepare('SELECT signature FROM sales WHERE id=?').get(sale.id).signature,signature);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,1);}finally{db.close();}
});
function enable(db){db.prepare("UPDATE users SET role='superadmin' WHERE username='admin'").run();db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1')").run();return db.prepare("SELECT * FROM users WHERE username='admin'").get();}
function accounts(db){const sa=enable(db),create=(actor,username,role,managerId)=>createSharedUser(db,{account:{username,name:username,password:'Persona2026!',role,managerId}},actor),a=create(sa,'manageruno','administrador'),b=create(sa,'managerdos','administrador'),x=create(a,'renzo','cajero'),y=create(a,'maria','cajero'),z=create(b,'lucia','cajero');return {sa,a,b,x,y,z,create};}
test('Tres roles y relaciones: SuperAdmin controla administradores, cada administrador solo sus cajeros y recuperación firmada',()=>{
 const db=openDb(':memory:'),local=openDb(':memory:');try{
  const {sa,a,b,x,create}=accounts(db);assert.equal(db.prepare('SELECT count(*) n FROM roles').get().n,3);
  assert.throws(()=>create(a,'intruso','administrador'),/Solo SuperAdmin/);
  assert.throws(()=>create(sa,'sinjefe','cajero'),/administrador activo/);
  assert.throws(()=>changeSharedUser(db,{id:x.id,name:'Alterado'},b),/permiso/);
  assert.throws(()=>changeSharedUser(db,{id:x.id,role:'administrador'},a),/Solo SuperAdmin/);
  assert.throws(()=>changeSharedUser(db,{id:b.id,role:'cajero',managerId:a.id},sa),/Reasigna sus cajeros/);
  assert.ok(!panelUsers(db,b).some(u=>u.id===x.id));
  applyUserFeed(local,userFeed(db,'caja-01',key),'caja-01',key);
  assert.equal(local.prepare('SELECT manager_id FROM account_profiles WHERE account_id=?').get(x.id).manager_id,a.id);
  changeSharedUser(db,{id:x.id},sa,{remove:true});applyUserFeed(local,userFeed(db,'caja-01',key),'caja-01',key);assert.equal(local.prepare('SELECT active FROM users WHERE id=?').get(x.id).active,0);
  assert.ok(panelUsers(db,sa).find(u=>u.id===x.id).deleted);
  changeSharedUser(db,{id:x.id},sa,{restore:true});applyUserFeed(local,userFeed(db,'caja-01',key),'caja-01',key);assert.equal(local.prepare('SELECT active FROM users WHERE id=?').get(x.id).active,1);assert.equal(local.prepare('SELECT user_id FROM deleted_users WHERE user_id=?').get(x.id),undefined);
  assert.throws(()=>changeLocalUser(db,{id:sa.id},sa,{remove:true}),/SuperAdmin/);
 }finally{db.close();local.close();}
});
test('Stock por cajero: asignaciones y ventas ACID, sin duplicar reserva ni descontar otro usuario',()=>{
 const central=openDb(':memory:'),local=openDb(':memory:');try{
  const {a,b,x,y,z}=accounts(central);applyUserFeed(local,userFeed(central,'caja-01',key),'caja-01',key);
  for(const [person,quantity] of [[x,10],[y,7]])allocateStock(local,'caja-01',a,{userId:person.id,productId:'775000001',quantity},key);
  assert.throws(()=>allocateStock(local,'caja-01',b,{userId:x.id,productId:'775000001',quantity:2},key),/permiso/);
  const grants=local.prepare('SELECT * FROM stock_allocations').all();
  for(const grant of grants){const body={payload:JSON.parse(grant.payload),signature:grant.signature};assert.equal(receiveAllocation(central,body,key).accepted,true);assert.equal(receiveAllocation(central,body,key).duplicate,true);}
  const sale=saveSale(local,'caja-01',x,{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:2}],cash:1000},key);
  const body={payload:sale,signature:sign(sale,key)};receiveSale(central,body,key);assert.equal(receiveSale(central,body,key).duplicate,true);
  assert.equal(cashierCatalog(local,'caja-01',x).find(p=>p.id==='775000001').stock,8);assert.equal(cashierCatalog(local,'caja-01',y).find(p=>p.id==='775000001').stock,7);assert.equal(cashierCatalog(local,'caja-01',z).find(p=>p.id==='775000001').stock,0);
  assert.equal(central.prepare('SELECT quantity FROM cashier_stocks WHERE device=? AND owner=? AND product_id=?').get('caja-01',x.id,'775000001').quantity,8);
  assert.equal(central.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,9983);
  assert.throws(()=>saveSale(local,'caja-01',x,{items:[{productId:'775000001',quantity:9}],cash:10000},key),/stock insuficiente/);
  assert.equal(local.prepare('SELECT count(*) n FROM sales').get().n,1);
  assert.equal(scopeSummary(central,b,centralSummary(central,()=>key)).sales.length,0);
 }finally{local.close();central.close();}
});
test('Una laptop permite administrador y varios cajeros: permisos, cola de asignación y persistencia offline tras reinicio',async()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-personal-stock-')),central=centralServer({path:join(root,'central.sqlite'),key,port:0});await new Promise(r=>central.server.listening?r():central.server.once('listening',r));const {a,b,x,y}=accounts(central.db),url=`http://127.0.0.1:${central.server.address().port}`,path=join(root,'box.sqlite');
 let box=localServer({path,device:'caja-01',key,port:0,central:url,sync:false});const listen=()=>new Promise(r=>box.server.listening?r():box.server.once('listening',r));await listen();
 const call=async(route,cookie,data)=>{const r=await fetch(`http://127.0.0.1:${box.server.address().port}/api/${route}`,{headers:{Cookie:cookie||'','Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};};
 try{
  await box.engine.syncUsers();const admin=await call('login',null,{username:a.username,password:'Persona2026!'});assert.equal(admin.status,200);
  const newAccount={name:'Nuevo cajero',username:'nuevo',password:'Persona2026!',role:'cajero'};
  assert.equal((await call('users',admin.cookie,{...newAccount,scope:'local'})).status,400);
  assert.equal((await call('users',admin.cookie,{...newAccount,scope:'shared',management:{username:a.username,password:'Persona2026!'}})).status,201);
  const newUser=box.db.prepare("SELECT id FROM users WHERE username='nuevo'").get();assert.equal(box.db.prepare('SELECT manager_id FROM account_profiles WHERE account_id=?').get(newUser.id).manager_id,a.id);
  const renzo=await call('login',null,{username:x.username,password:'Persona2026!'}),maria=await call('login',null,{username:y.username,password:'Persona2026!'});assert.equal(renzo.status,200);assert.equal(maria.status,200);
  assert.equal((await call('stock/allocate',renzo.cookie,{userId:y.id,productId:'775000001',quantity:10})).status,400);
  assert.equal((await call('stock/allocate',admin.cookie,{userId:x.id,productId:'775000001',quantity:10})).status,201);
  assert.equal((await call('stock/allocate',admin.cookie,{userId:y.id,productId:'775000001',quantity:6})).status,201);
  assert.equal((await call('sales',renzo.cookie,{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000})).status,201);
  const other=await call('state',maria.cookie);assert.equal(other.data.sales.length,0);assert.equal(other.data.products.find(p=>p.id==='775000001').stock,6);
  const otherAdmin=await call('login',null,{username:b.username,password:'Persona2026!'});assert.equal((await call('stock/allocate',otherAdmin.cookie,{userId:x.id,productId:'775000001',quantity:1})).status,400);
  await box.engine.tick(true);assert.equal(central.db.prepare('SELECT count(*) n FROM stock_allocations').get().n,2);assert.equal(central.db.prepare('SELECT count(*) n FROM sales').get().n,1);assert.equal(box.db.prepare('SELECT count(*) n FROM outbox').get().n,0);
  await new Promise(r=>central.server.close(r));central.db.close();
  await new Promise(r=>box.server.close(r));box.db.close();box=localServer({path,device:'caja-01',key,port:0,central:url,sync:false});await listen();
  const cached=await call('login',null,{username:x.username,password:'Persona2026!'});assert.equal(cached.status,200);assert.equal((await call('sales',cached.cookie,{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000})).status,201);
  assert.equal((await call('state',cached.cookie)).data.products.find(p=>p.id==='775000001').stock,8);
 }finally{box.engine.stop();await new Promise(r=>box.server.close(r));box.db.close();if(central.server.listening){await new Promise(r=>central.server.close(r));central.db.close();}}
});
