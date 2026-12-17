import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fetch} from 'undici';
import {setupTls} from '../scripts/secure-setup.js';
import {trustedAgent} from '../src/tls.js';
import {centralServer} from '../src/central.js';
import {openDb,sign,passwordHash} from '../src/db.js';
import {saveSale} from '../src/domain.js';
import {captureInventory} from '../src/inventory.js';
import {provisionRegister} from '../src/topology.js';

const root=mkdtempSync(join(tmpdir(),'nexo-panel-'));setupTls(root);
const tls={cert:readFileSync(join(root,'central.crt')),key:readFileSync(join(root,'central.key'))};
const key='central-panel-secret-do-not-expose',management={username:'admin',password:'Admin2026!'};
async function fixture({secure=true}={}){
 const central=centralServer({path:':memory:',key,port:0,...(secure?{tls}:{})});await new Promise(r=>central.server.listening?r():central.server.once('listening',r));
 const agent=secure?trustedAgent(join(root,'ca.crt')):undefined,base=`${secure?'https':'http'}://127.0.0.1:${central.server.address().port}`;
 const call=async(path,{data,cookie,csrf,headers={}}={})=>{const r=await fetch(base+path,{dispatcher:agent,headers:{...(cookie?{Cookie:cookie}:{}),...(csrf?{'X-CSRF-Token':csrf}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(data!==undefined?{method:'POST',body:JSON.stringify(data)}:{})});const text=await r.text();return {status:r.status,headers:r.headers,data:r.headers.get('content-type')?.includes('application/json')?JSON.parse(text):text};};
 const login=async()=>{const result=await call('/admin/api/login',{data:management});assert.equal(result.status,200);return {cookie:result.headers.get('set-cookie').split(';')[0],csrf:result.data.csrf,result};};
 return {...central,call,login,async close(){central.server.closeAllConnections();await new Promise(r=>central.server.close(r));central.db.close();await agent?.close();}};
}
test('Panel HTTPS independiente: login, resumen consolidado, filtros Perú e inventarios sin alterar ventas o stocks',async()=>{
 const f=await fixture(),local=openDb(':memory:');
 try{
  for(const [branch,device,credential,createdAt] of [['norte','sucursal-red-caja-01','box-key-01','2026-11-01T04:30:00.000Z'],['sur','sucursal-red-caja-02','box-key-02','2026-11-01T05:30:00.000Z']]){
   for(const db of [f.db,local])provisionRegister(db,{branch,branchName:branch,device,stock:100});
   f.db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run(device,credential);
   const actor=local.prepare("SELECT * FROM users WHERE username='cajero'").get(),sale={...saveSale(local,device,actor,{items:[{productId:'775000001',quantity:1}],cash:1000},credential),createdAt};
   const received=await f.call('/sales',{data:{payload:sale,signature:sign(sale,credential)},headers:{Authorization:'Bearer '+credential}});assert.equal(received.status,200);
   const payload=captureInventory(local,device,{advance:true});assert.equal((await f.call('/inventory/report',{data:{payload,signature:sign(payload,credential)},headers:{Authorization:'Bearer '+credential}})).status,200);
  }
  const before=f.db.prepare('SELECT * FROM stocks ORDER BY device,product_id').all(),saleRows=f.db.prepare('SELECT * FROM sales ORDER BY id').all();
  assert.equal((await f.call('/summary')).status,401);
  const {cookie,csrf,result}=await f.login();assert.match(result.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Strict; Path=\//);
  const summary=await f.call('/summary',{cookie});assert.equal(summary.status,200);assert.equal(summary.data.scope,'cadena');assert.equal(summary.data.sales.length,2);assert.equal(summary.data.totals.count,2);
  assert.equal((await f.call('/summary?from=2026-11-01&to=2026-11-01',{cookie})).data.sales.length,1);
  assert.equal((await f.call('/summary?branch=norte',{cookie})).data.sales[0].device,'sucursal-red-caja-01');
  assert.equal((await f.call('/summary?device=sucursal-red-caja-02',{cookie})).data.sales.length,1);
  assert.equal((await f.call('/summary?from=2026-02-30',{cookie})).status,400);
  assert.equal((await f.call('/summary?from=2026-11-02&to=2026-11-01',{cookie})).status,400);
  const inventory=await f.call('/admin/api/inventory',{cookie});assert.equal(inventory.data.boxes.length,2);
  const users=await f.call('/admin/api/users',{cookie});for(const response of [result,summary,inventory,users]){const text=JSON.stringify(response.data);for(const secret of [key,'box-key-01','box-key-02',f.db.prepare("SELECT password FROM users WHERE username='admin'").get().password])assert.ok(!text.includes(secret));}
  assert.deepEqual(f.db.prepare('SELECT * FROM stocks ORDER BY device,product_id').all(),before);assert.deepEqual(f.db.prepare('SELECT * FROM sales ORDER BY id').all(),saleRows);
  // La identidad de caja sigue limitada aunque el panel acceda a la cadena.
  const own=await f.call('/summary',{headers:{Authorization:'Bearer box-key-01','X-POS-Device':'sucursal-red-caja-01'}});assert.equal(own.data.scope,'caja');assert.equal(own.data.sales.length,1);
  for(const asset of ['/admin/','/admin/app.js','/admin/style.css'])assert.equal((await f.call(asset)).status,200);
  assert.equal((await f.call('/admin/api/logout',{cookie,csrf,data:{}})).status,200);assert.equal((await f.call('/summary',{cookie})).status,401);
 }finally{local.close();await f.close();}
});
test('Seguridad del panel: permisos, CSRF, origen, revocación y límite de intentos',async()=>{
 const f=await fixture();try{
  assert.equal((await f.call('/admin/api/login',{data:{username:'cajero',password:'Caja2026!'}})).status,401);
  const {cookie,csrf}=await f.login();
  assert.equal((await f.call('/admin/api/logout',{cookie,data:{}})).status,403);
  assert.equal((await f.call('/admin/api/logout',{cookie,csrf,data:{},headers:{Origin:'https://otro.example'}})).status,403);
  assert.equal((await f.call('/admin/api/users',{headers:{Authorization:'Bearer '+key}})).status,401);
  f.db.prepare("UPDATE users SET password=? WHERE username='admin'").run(passwordHash('Cambiada2026!'));
  assert.equal((await f.call('/admin/api/session',{cookie})).status,401);
  for(let i=0;i<5;i++)assert.equal((await f.call('/admin/api/login',{data:management})).status,401);
  assert.equal((await f.call('/admin/api/login',{data:management})).status,429);
 }finally{await f.close();}
 const plain=await fixture({secure:false});try{assert.equal((await plain.call('/admin/')).status,403);assert.equal((await plain.call('/health')).status,200);}finally{await plain.close();}
});
test('Usuarios desde panel: crea, modifica y elimina con directorio existente y sin hashes en respuestas',async()=>{
 const f=await fixture();try{
  const {cookie,csrf}=await f.login();const created=await f.call('/admin/api/users',{cookie,csrf,data:{action:'create',account:{username:'centralcajero',name:'Cajero compartido',role:'cajero',password:'Compartida2026!'}}});assert.equal(created.status,200);const id=created.data.user.id;assert.equal(created.data.user.password,undefined);
  assert.equal((await f.call('/admin/api/users',{cookie,csrf,data:{action:'update',id,name:'Nombre actualizado'}})).status,200);
  assert.equal(f.db.prepare('SELECT name FROM shared_users WHERE id=?').get(id).name,'Nombre actualizado');
  const feed=await f.call('/users',{headers:{Authorization:'Bearer '+key,'X-POS-Device':'caja-01'}});assert.ok(feed.data.payload.users.some(u=>u.id===id));
  assert.equal((await f.call('/admin/api/users',{cookie,csrf,data:{action:'delete',id}})).status,200);assert.equal(f.db.prepare('SELECT active FROM shared_users WHERE id=?').get(id).active,0);
  assert.ok(!(await f.call('/admin/api/users',{cookie})).data.users.some(u=>u.id===id));
 }finally{await f.close();}
});

test('Panel HTTPS con SuperAdmin: crea administradores, vincula cajeros, limita al administrador y recupera cuentas',async()=>{
 const f=await fixture();try{
  f.db.prepare("UPDATE users SET role='superadmin' WHERE username='admin'").run();f.db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1')").run();
  const sa=await f.login();assert.equal(sa.result.data.user.role,'superadmin');
  const create=async(credentials,account)=>f.call('/admin/api/users',{...credentials,data:{action:'create',account}});
  const first=await create(sa,{name:'Administrador Uno',username:'jefeuno',role:'administrador',password:'Persona2026!'});assert.equal(first.status,200);
  const second=await create(sa,{name:'Administrador Dos',username:'jefedos',role:'administrador',password:'Persona2026!'});assert.equal(second.status,200);
  assert.equal((await create(sa,{name:'Sin administrador',username:'sinjefe',role:'cajero',password:'Persona2026!'})).status,409);
  const cashier=await create(sa,{name:'Renzo',username:'renzo',role:'cajero',password:'Persona2026!',managerId:first.data.user.id});assert.equal(cashier.status,200);
  const logged=await f.call('/admin/api/login',{data:{username:'jefedos',password:'Persona2026!'}});assert.equal(logged.status,200);const admin={cookie:logged.headers.get('set-cookie').split(';')[0],csrf:logged.data.csrf};
  assert.equal((await create(admin,{name:'Prohibido',username:'prohibido',role:'administrador',password:'Persona2026!'})).status,409);
  assert.equal((await f.call('/admin/api/users',{...admin,data:{action:'delete',id:cashier.data.user.id}})).status,409);
  assert.ok(!(await f.call('/admin/api/users',admin)).data.users.some(u=>u.id===cashier.data.user.id));
  assert.equal((await f.call('/admin/api/users',{...sa,data:{action:'delete',id:cashier.data.user.id}})).status,200);
  assert.equal((await f.call('/admin/api/users',{...sa,data:{action:'restore',id:cashier.data.user.id}})).status,200);
  const recovered=(await f.call('/admin/api/users',sa)).data.users.find(u=>u.id===cashier.data.user.id);assert.equal(recovered.active,1);assert.equal(recovered.managerId,first.data.user.id);
 }finally{await f.close();}
});
