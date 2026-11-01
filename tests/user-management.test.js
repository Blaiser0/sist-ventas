import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {localServer} from '../src/local.js';
import {centralServer} from '../src/central.js';
const root=mkdtempSync(join(tmpdir(),'nexo-user-actions-')),key='user-actions-test',management={username:'admin',password:'Admin2026!'},report={date:new Date().toISOString(),tests:[]};
const listen=s=>new Promise(r=>s.listening?r():s.once('listening',r)),close=s=>new Promise(r=>s.close(r));
async function call(box,path,cookie,data){const r=await fetch(`http://127.0.0.1:${box.server.address().port}/api/${path}`,{headers:{Cookie:cookie||'','Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});return {status:r.status,data:await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0],setCookie:r.headers.get('set-cookie')};}
const login=(box,username='admin',password='Admin2026!')=>call(box,'login',null,{username,password});
function check(name,fn){test(name,async()=>{try{await fn();report.tests.push({name,status:'Aprobado'});}catch(e){report.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-gestion-usuarios.json',JSON.stringify(report,null,2));}});}
check('Modificar y eliminar cuenta local: invalida sesión, conserva ventas y protege administrador',async()=>{
 const box=localServer({path:join(root,'local.sqlite'),key,port:0,sync:false,central:'http://127.0.0.1:1'});await listen(box.server);
 try{const admin=await login(box);assert.equal((await call(box,'users',admin.cookie,{name:'Juan',username:'juan',password:'Juan2026!!',role:'cajero'})).status,201);const id=box.db.prepare("SELECT id FROM users WHERE username='juan'").get().id,user=await login(box,'juan','Juan2026!!');
  const sale=await call(box,'sales',user.cookie,{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000});assert.equal(sale.status,201);
  assert.equal((await call(box,'users/update',user.cookie,{id,name:'Intruso'})).status,400);assert.equal((await call(box,'users/update',admin.cookie,{id,name:'Juan Pérez',username:'juan_nuevo',password:'Nueva2026!!',role:'cajero'})).status,200);
  assert.equal((await call(box,'state',user.cookie)).status,401);assert.equal((await login(box,'juan','Juan2026!!')).status,401);assert.equal((await login(box,'juan_nuevo','Nueva2026!!')).status,200);
  const adminId=box.db.prepare("SELECT id FROM users WHERE username='admin'").get().id;assert.equal((await call(box,'users/delete',admin.cookie,{id:adminId})).status,400);assert.equal((await call(box,'users/update',admin.cookie,{id:adminId,role:'cajero'})).status,400);
  assert.equal((await call(box,'users/delete',admin.cookie,{id})).status,200);const state=await call(box,'state',admin.cookie);assert.ok(!state.data.users.some(u=>u.id===id));assert.equal(state.data.sales[0].cashier.name,'Juan');assert.equal(state.data.sales.length,1);assert.equal((await login(box,'juan_nuevo','Nueva2026!!')).status,401);
 }finally{await close(box.server);box.db.close();}
});
check('Edición y eliminación central se propagan, revocan sesiones y mantienen historial',async()=>{
 const central=centralServer({path:join(root,'central.sqlite'),key,port:0});await listen(central.server);const url=`http://127.0.0.1:${central.server.address().port}`,a=localServer({device:'caja-01',path:join(root,'a.sqlite'),key,port:0,sync:false,central:url}),b=localServer({device:'caja-02',path:join(root,'b.sqlite'),key,port:0,sync:false,central:url});await Promise.all([listen(a.server),listen(b.server)]);
 try{const aa=await login(a),bb=await login(b);assert.equal((await call(a,'users',aa.cookie,{scope:'shared',management,name:'Ana',username:'ana',password:'AnaGlobal2026!',role:'cajero'})).status,201);const id=a.db.prepare("SELECT id FROM users WHERE username='ana'").get().id,user=await login(b,'ana','AnaGlobal2026!');assert.equal(user.status,200);
  assert.equal((await call(b,'sales',user.cookie,{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000})).status,201);
  assert.equal((await call(a,'users/update',aa.cookie,{id,name:'Ana Editada',username:'ana_editada',role:'cajero',password:'AnaNueva2026!',management:{username:'cajero',password:'Caja2026!'}})).status,403);
  assert.equal((await call(a,'users/update',aa.cookie,{id,name:'Ana Editada',username:'ana_editada',role:'cajero',password:'AnaNueva2026!',management})).status,200);await b.engine.tick();assert.equal((await call(b,'state',user.cookie)).status,401);assert.equal((await login(b,'ana_editada','AnaNueva2026!')).status,200);
  // Campo vacío conserva el hash/contraseña anterior.
  const hash=a.db.prepare('SELECT password FROM users WHERE id=?').get(id).password;assert.equal((await call(a,'users/update',aa.cookie,{id,name:'Ana Actualizada',password:'',management})).status,200);assert.equal(a.db.prepare('SELECT password FROM users WHERE id=?').get(id).password,hash);
  assert.equal((await call(a,'users/delete',aa.cookie,{id,management})).status,200);await b.engine.tick();const state=await call(b,'state',bb.cookie);assert.ok(!state.data.users.some(u=>u.username==='ana_editada'));assert.equal(state.data.sales.length,1);assert.equal(state.data.sales[0].cashier.name,'Ana');assert.equal((await login(b,'ana_editada','AnaNueva2026!')).status,401);assert.equal(central.db.prepare('SELECT count(*) n FROM shared_user_deletions').get().n,1);
 }finally{for(const item of [a,b,central]){item.engine?.stop();await close(item.server);item.db.close();}}
});
check('Administrador cierra sesión: cookie caducada y token anterior rechazado',async()=>{
 const box=localServer({path:join(root,'logout.sqlite'),key,port:0,sync:false});await listen(box.server);
 try{const admin=await login(box);assert.equal(admin.status,200);assert.equal((await call(box,'state',admin.cookie)).status,200);const logout=await call(box,'logout',admin.cookie,{});assert.equal(logout.status,200);assert.ok(logout.setCookie.includes('Max-Age=0'));assert.equal((await call(box,'state',admin.cookie)).status,401);}finally{await close(box.server);box.db.close();}
});
