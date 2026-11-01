import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb,checkPassword,sign} from '../src/db.js';
import {centralServer} from '../src/central.js';
import {localServer} from '../src/local.js';
import {applyUserFeed,userFeed,createSharedUser} from '../src/shared-users.js';
import {provisionRegister} from '../src/topology.js';
const root=mkdtempSync(join(tmpdir(),'nexo-shared-users-')),key='shared-users-test-secret',management={username:'admin',password:'Admin2026!'},report={date:new Date().toISOString(),tests:[]};
const listen=s=>new Promise(r=>s.listening?r():s.once('listening',r));
const close=s=>new Promise(r=>s.close(r));
function check(name,run){test(name,{timeout:40000},async()=>{try{await run();report.tests.push({name,status:'Aprobado'});}catch(e){report.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-usuarios-compartidos.json',JSON.stringify(report,null,2));}});}
async function login(box,username='admin',password='Admin2026!'){
 const r=await fetch(`http://127.0.0.1:${box.server.address().port}/api/login`,{method:'POST',body:JSON.stringify({username,password})});return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],data:await r.json()};
}
async function call(box,cookie,path,data){const r=await fetch(`http://127.0.0.1:${box.server.address().port}/api/${path}`,{headers:{Cookie:cookie||'','Content-Type':'application/json'},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});return {status:r.status,data:await r.json()};}
check('Crear una vez en caja A, descargar en B, login y venta offline después de reiniciar B',async()=>{
 const centralPath=join(root,'central.sqlite'),pathA=join(root,'a.sqlite'),pathB=join(root,'b.sqlite');let central=centralServer({path:centralPath,key,port:0});await listen(central.server);const port=central.server.address().port,url=`http://127.0.0.1:${port}`;
 const deviceB='otra-sucursal-caja-01',keyB='otra-credencial-de-caja',provisionB={branch:'otra-sucursal',branchName:'Otra sucursal'};provisionRegister(central.db,{...provisionB,device:deviceB});central.db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run(deviceB,keyB);
 const a=localServer({device:'caja-01',path:pathA,key,port:0,central:url,sync:false});let b=localServer({device:deviceB,path:pathB,key:keyB,provision:provisionB,port:0,central:url,sync:false});await Promise.all([listen(a.server),listen(b.server)]);
 try{
  const admin=await login(a),created=await call(a,admin.cookie,'users',{scope:'shared',name:'María Cajera',username:'maria',password:'Maria2026!',role:'cajero',management,operationId:crypto.randomUUID()});assert.equal(created.status,201);assert.equal(created.data.scope,'shared');assert.equal(central.db.prepare('SELECT count(*) n FROM shared_users').get().n,1);
  // El primer login solicita la descarga aunque no hubiera sesión previa en B.
  const user=await login(b,'maria','Maria2026!');assert.equal(user.status,200);assert.equal((await call(b,user.cookie,'users',{name:'Intruso'})).status,400);
  const state=await call(b,user.cookie,'state');assert.deepEqual(state.data.users,[]);assert.ok(!JSON.stringify(state.data).includes(central.db.prepare('SELECT password FROM shared_users').get().password));
  await close(b.server);b.db.close();await close(central.server);central.db.close();central=null;
  b=localServer({device:deviceB,path:pathB,key:keyB,provision:provisionB,port:0,central:url,sync:false});await listen(b.server);const offline=await login(b,'maria','Maria2026!');assert.equal(offline.status,200);
  const sale=await call(b,offline.cookie,'sales',{requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000});assert.equal(sale.status,201);assert.equal(sale.data.cashier.name,'María Cajera');assert.equal(b.db.prepare('SELECT count(*) n FROM outbox').get().n,1);
  assert.equal(sale.data.branch,'otra-sucursal');report.offlineLoginAndSale=true;report.crossBranch=true;report.distinctDeviceCredentials=true;
 }finally{await close(a.server);a.db.close();await close(b.server);b.db.close();if(central){await close(central.server);central.db.close();}}
});
check('Publicar cuenta local existente sin cambiar contraseña y detectar colisiones explícitas',async()=>{
 const central=centralServer({path:join(root,'promote-central.sqlite'),key,port:0});await listen(central.server);const url=`http://127.0.0.1:${central.server.address().port}`,a=localServer({device:'caja-01',path:join(root,'promote-a.sqlite'),key,port:0,central:url,sync:false}),b=localServer({device:'caja-02',path:join(root,'promote-b.sqlite'),key,port:0,central:url,sync:false});await Promise.all([listen(a.server),listen(b.server)]);
 try{const aa=await login(a),bb=await login(b);assert.equal((await call(a,aa.cookie,'users',{name:'Carlos',username:'carlos',password:'Carlos2026!',role:'cajero',scope:'local'})).status,201);assert.equal((await call(b,bb.cookie,'users',{name:'Otro Carlos',username:'carlos',password:'OtraClave2026!',role:'cajero',scope:'local'})).status,201);
  const local=a.db.prepare("SELECT * FROM users WHERE username='carlos'").get(),oldB=b.db.prepare("SELECT * FROM users WHERE username='carlos'").get();const result=await call(a,aa.cookie,'users/publish',{id:local.id,management});assert.equal(result.status,200);assert.equal(a.db.prepare("SELECT password FROM users WHERE username='carlos'").get().password,local.password);
  assert.equal((await call(b,bb.cookie,'users/download',{})).status,200);assert.equal(b.db.prepare("SELECT password FROM users WHERE username='carlos'").get().password,oldB.password);const conflict=b.db.prepare('SELECT * FROM user_conflicts').get();assert.equal(conflict.username,'carlos');
  assert.equal((await call(b,bb.cookie,'users/adopt',{centralId:conflict.central_id,management:{username:'admin',password:'incorrecta'}})).status,403);assert.equal((await call(b,bb.cookie,'users/adopt',{centralId:conflict.central_id,management})).status,200);
  const adopted=b.db.prepare("SELECT * FROM users WHERE username='carlos'").get();assert.equal(adopted.id,oldB.id);assert.ok(checkPassword('Carlos2026!',adopted.password));assert.equal((await login(b,'carlos','Carlos2026!')).status,200);report.promotionPreservedPassword=true;report.collisionNeedsExplicitAdoption=true;
 }finally{for(const item of [a,b,central]){await close(item.server);item.db.close();}}
});
check('Autorización central, cambios de estado, sesión revocada y descarga automática',async()=>{
 const central=centralServer({path:join(root,'status-central.sqlite'),key,port:0});await listen(central.server);const box=localServer({path:join(root,'status-box.sqlite'),device:'caja-01',key,port:0,central:`http://127.0.0.1:${central.server.address().port}`,sync:false});await listen(box.server);
 try{const admin=await login(box),account={scope:'shared',name:'Pedro',username:'pedro',password:'Pedro2026!',role:'cajero',operationId:crypto.randomUUID()};assert.equal((await call(box,admin.cookie,'users',{...account,management:{username:'cajero',password:'Caja2026!'}})).status,403);assert.equal(central.db.prepare('SELECT count(*) n FROM shared_users').get().n,0);
  assert.equal((await call(box,admin.cookie,'users',{...account,management})).status,201);const user=await login(box,'pedro','Pedro2026!');assert.equal(user.status,200);const centralId=central.db.prepare("SELECT id FROM shared_users WHERE username='pedro'").get().id;
  assert.equal((await call(box,admin.cookie,'users/status',{centralId,active:0,management})).status,200);assert.equal((await call(box,user.cookie,'state')).status,401);assert.equal((await login(box,'pedro','Pedro2026!')).status,401);assert.equal((await call(box,admin.cookie,'users/status',{centralId,active:1,management})).status,200);assert.equal((await login(box,'pedro','Pedro2026!')).status,200);
  // El ciclo normal también descarga usuarios sin depender de un login fallido.
  const centralAdmin=central.db.prepare("SELECT * FROM users WHERE username='admin'").get();createSharedUser(central.db,{account:{username:'lucia',name:'Lucía',role:'cajero',password:'Lucia2026!'}},centralAdmin);await box.engine.tick();assert.ok(box.db.prepare("SELECT id FROM users WHERE username='lucia'").get());
  assert.notEqual((await login(box)).cookie.split('=')[0], 'pos');report.centralAdminRequired=true;report.revocationAppliedAfterDownload=true;
 }finally{for(const item of [box,central]){item.engine?.stop();await close(item.server);item.db.close();}}
});
check('Directorio firmado: rechazo de manipulación y de versiones antiguas',()=>{
 const central=openDb(':memory:'),local=openDb(':memory:'),actor=central.prepare("SELECT * FROM users WHERE username='admin'").get();createSharedUser(central,{account:{name:'Elena',username:'elena',password:'Elena2026!',role:'cajero'}},actor);const feed=userFeed(central,'caja-01',key);assert.throws(()=>applyUserFeed(local,{...feed,payload:{...feed.payload,device:'caja-02'}},'caja-01',key),/auténtico/);applyUserFeed(local,feed,'caja-01',key);central.prepare("UPDATE shared_users SET active=0,version=2 WHERE username='elena'").run();applyUserFeed(local,userFeed(central,'caja-01',key),'caja-01',key);assert.throws(()=>applyUserFeed(local,feed,'caja-01',key),/antigua/);assert.equal(local.prepare("SELECT active FROM users WHERE username='elena'").get().active,0);central.close();local.close();
});
