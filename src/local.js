import {saveLocalProduct} from './catalog-sync.js';
import {scopeInventories,scopeSummary} from './panel-scope.js';
import {scopedLocalState} from './user-state.js';
import {hierarchyEnabled,managerFor,saveManager,canonicalId,requireManage,visibleSale} from './access.js';
import {cashierCatalog,allocateStock} from './cashier-stock.js';
import {loadMetrics} from './metrics.js';
import { randomBytes,randomUUID } from 'node:crypto';
import { readFileSync,existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { openDb,secret,checkPassword,passwordHash,transaction,audit,money,sign } from './db.js';
import { catalog,saveSale,sales } from './domain.js';
import { SyncEngine } from './sync.js';
import { serve,json,body } from './http.js';
import {provisionRegister,bindLocalIdentity,validId} from './topology.js';
import {deviceSecret} from './db.js';
import {resolve,dirname} from 'node:path';
import {isMainThread} from 'node:worker_threads';
import {startAsyncBox} from './async-box.js';
import {applyUserFeed} from './shared-users.js';
import {changeLocalUser} from './user-management.js';
import {inventoryForAdmin} from './inventory.js';
export function localServer({device='caja-01',port=3100,path=`data/${device}.sqlite`,key=secret(),central='https://127.0.0.1:4100',sync=true,provision,caPath}={}) {
  if(!validId(device))throw Error('Identificador de caja inválido');
  const db=openDb(path);if(provision)provisionRegister(db,{...provision,device});
  const register=db.prepare('SELECT * FROM registers WHERE id=?').get(device);if(!register){db.close();throw Error('Caja no provisionada');}bindLocalIdentity(db,device);
  const branch=db.prepare('SELECT * FROM branches WHERE id=?').get(register.branch_id),engine=new SyncEngine(db,central,key,{caPath}),sessions=new Map(),failures=new Map();
  const server=serve(async(req,res)=>{
    const url=new URL(req.url,'http://localhost');
    if(!['127.0.0.1','localhost'].includes((req.headers.host||'').split(':')[0])) return json(res,403,{error:'Host no autorizado'});
    if(req.headers.origin && req.headers.origin!==`http://127.0.0.1:${server.address().port}` && req.headers.origin!==`http://localhost:${server.address().port}`) return json(res,403,{error:'Origen no autorizado'});
    if(!url.pathname.startsWith('/api/')) {
      const files={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/users.js':['users.js','text/javascript'],'/inventory.js':['inventory.js','text/javascript'],'/cashier.js':['cashier.js','text/javascript'],'/checkout.js':['checkout.js','text/javascript'],'/receipt-fields.js':['receipt-fields.js','text/javascript'],'/style.css':['style.css','text/css'],'/cashier.css':['cashier.css','text/css']}; const file=files[url.pathname];
      if(!file) return json(res,404,{error:'No encontrado'});
      res.writeHead(200,{'Content-Type':file[1]+'; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'});return res.end(readFileSync(new URL('../public/'+file[0],import.meta.url)));
    }
    if(url.pathname==='/api/login' && req.method==='POST') {
      const data=await body(req),name=String(data.username||''),f=failures.get(name);
      if(f?.until>Date.now()) return json(res,429,{error:'Demasiados intentos. Espere un minuto.'});
      let user=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(name);
      let authenticated=user&&checkPassword(String(data.password||''),user.password);
      if(!authenticated){await engine.syncUsers();user=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(name);authenticated=user&&checkPassword(String(data.password||''),user.password);}
      if(!authenticated) {const count=(f?.count||0)+1;failures.set(name,{count,until:count>=5?Date.now()+60000:0});return json(res,401,{error:'Credenciales incorrectas'});}
      failures.delete(name); const token=randomBytes(32).toString('hex');sessions.set(token,{id:user.id,expires:Date.now()+12*3600000,fingerprint:sign({password:user.password,username:user.username,role:user.role},key)});audit(db,user.username,'inicio_sesion',{device});
      if(user.role==='cajero')db.prepare("INSERT INTO settings VALUES ('last_cashier',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(user.id);
      res.setHeader('Set-Cookie',`pos_${device}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200`);return json(res,200,{ok:true});
    }
    const token=req.headers.cookie?.split(/;\s*/).find(value=>value.startsWith(`pos_${device}=`))?.slice(device.length+5),session=sessions.get(token);
    const stored=session&&session.expires>Date.now()?db.prepare('SELECT id,username,name,role,password FROM users WHERE id=? AND active=1').get(session.id):null;
    const validSession=stored&&session.fingerprint===sign({password:stored.password,username:stored.username,role:stored.role},key);
    const user=validSession?{id:stored.id,username:stored.username,name:stored.name,role:stored.role}:null;
    if(!user) return json(res,401,{error:'Inicie sesión'});
    const admin=()=>{if(!['administrador','superadmin'].includes(user.role)) throw Error('Operación exclusiva del administrador');};
    if(url.pathname==='/api/metrics')return json(res,200,await loadMetrics());
    if(url.pathname==='/api/logout') {sessions.delete(token);res.setHeader('Set-Cookie',`pos_${device}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);return json(res,200,{ok:true});}
    if(url.pathname==='/api/state') return json(res,200,scopedLocalState(db,user,{user,device,branch,centralUrl:central,catalogQueue:user.role==='administrador'?db.prepare("SELECT product_id,status,last_error FROM catalog_events WHERE status<>'sincronizada' ORDER BY sequence").all():[],products:catalog(db,device),sales:sales(db,key),sync:engine.state,queue:db.prepare('SELECT * FROM outbox').all(),conflicts:db.prepare('SELECT * FROM conflicts ORDER BY id DESC LIMIT 100').all(),movements:db.prepare('SELECT * FROM movements ORDER BY created_at DESC LIMIT 200').all(),branches:db.prepare('SELECT * FROM branches').all(),registers:db.prepare('SELECT * FROM registers').all(),users:user.role==='administrador'?db.prepare('SELECT u.id,u.username,u.name,u.role,u.active,l.central_id FROM users u LEFT JOIN shared_user_links l ON l.local_id=u.id WHERE NOT EXISTS (SELECT 1 FROM deleted_users d WHERE d.user_id=u.id)').all():[],userConflicts:user.role==='administrador'?db.prepare('SELECT * FROM user_conflicts ORDER BY username').all():[],audit:user.role==='administrador'?db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all():[]}));
    if(url.pathname==='/api/status')return json(res,200,{sync:engine.state});
    if(url.pathname==='/api/catalog/repair'&&req.method==='POST'){admin();db.prepare("DELETE FROM settings WHERE name='catalog_repair_v1'").run();return json(res,200,{requested:true,sync:await engine.tick(true)});}
    if(url.pathname==='/api/inventory'&&['GET','POST'].includes(req.method)){
      admin();const input=req.method==='POST'?await body(req):{};
      try{return json(res,200,scopeInventories(db,user,await inventoryForAdmin(db,engine,device,user.id,{management:input.management})));}catch(e){return json(res,e.status||503,{error:e.message});}
    }
    if(url.pathname==='/api/products/lookup'&&req.method==='GET'){
      const code=url.searchParams.get('code')||'';if(!code||code.length>64)throw Error('Código inválido');
      const product=cashierCatalog(db,device,user).find(p=>p.barcode===code&&p.active);
      return json(res,product?200:404,product||{error:'Producto no encontrado'});
    }
    if(url.pathname==='/api/sales' && req.method==='POST'){const data=await body(req);if(!data.requestId)throw Error('El cobro requiere requestId');return json(res,201,saveSale(db,device,user,data,key));}
    if(url.pathname==='/api/stock/allocate'&&req.method==='POST'){admin();return json(res,201,allocateStock(db,device,user,await body(req),key));}
    if(url.pathname==='/api/products'&&req.method==='POST'){admin();return json(res,200,saveLocalProduct(db,device,user,await body(req),key));}
    if(url.pathname==='/api/users' && req.method==='POST') {
      admin();const p=await body(req);if(hierarchyEnabled(db)&&p.scope!=='shared')throw Error('Crea una cuenta compartida para que SuperAdmin pueda administrarla y recuperarla');if(!p.name?.trim()||!/^[a-zA-Z0-9_-]{3,30}$/.test(p.username)||typeof p.password!=='string'||p.password.length<10||p.password.length>256||!['cajero','administrador'].includes(p.role))throw Error('Usuario inválido; contraseña de 10 a 256 caracteres');
      if(p.scope==='shared'){
        try{const created=await engine.request('/users',{method:'POST',body:JSON.stringify({management:p.management,operationId:p.operationId||randomUUID(),account:{name:p.name,username:p.username,password:p.password,role:p.role,managerId:p.managerId}})});const result=await engine.syncUsers();audit(db,user.username,'usuario_compartido_solicitado',{username:p.username,centralId:created.id});return json(res,201,{ok:true,scope:'shared',downloaded:!!result,userSync:engine.state.users});}
        catch(e){return json(res,e.status||503,{error:e.message||'Central no disponible; no se creó una cuenta local sustituta'});}
      }
      const manager=managerFor(db,user,p.role,p.managerId);if(db.prepare('SELECT id FROM users WHERE username=?').get(p.username))throw Error('El nombre de usuario ya está en uso o reservado por una cuenta eliminada');const id=randomUUID();transaction(db,()=>{db.prepare('INSERT INTO users VALUES (?,?,?,?,?,1)').run(id,p.username,p.name,passwordHash(p.password),p.role);saveManager(db,id,manager);});audit(db,user.username,'usuario_local_creado',{username:p.username});return json(res,201,{ok:true,scope:'local'});
    }
    if(['/api/users/update','/api/users/delete','/api/users/restore'].includes(url.pathname)&&req.method==='POST'){
      admin();const p=await body(req),remove=url.pathname.endsWith('/delete'),restore=url.pathname.endsWith('/restore'),target=db.prepare('SELECT * FROM users WHERE id=?').get(p.id);if(!target)throw Error('Usuario no encontrado');requireManage(db,user,target);if(remove&&target.id===user.id)throw Error('No puedes eliminar tu propia sesión');
      const link=db.prepare('SELECT central_id FROM shared_user_links WHERE local_id=?').get(target.id);
      if(!link)return json(res,200,changeLocalUser(db,p,user,{remove,restore}));
      try{await engine.request(remove?'/users/delete':restore?'/users/restore':'/users/update',{method:'POST',body:JSON.stringify({id:link.central_id,management:p.management,name:p.name,username:p.username,role:p.role,password:p.password,managerId:p.managerId})});const result=await engine.syncUsers();return json(res,200,{ok:true,scope:'shared',downloaded:!!result,userSync:engine.state.users});}catch(e){return json(res,e.status||503,{error:e.message});}
    }
    if(url.pathname==='/api/users/publish'&&req.method==='POST'){
      admin();const p=await body(req),account=db.prepare('SELECT * FROM users WHERE id=?').get(p.id);if(!account||!account.active)throw Error('Cuenta local no disponible');if(db.prepare('SELECT central_id FROM shared_user_links WHERE local_id=?').get(account.id))throw Error('La cuenta ya está compartida');
      try{const created=await engine.request('/users',{method:'POST',body:JSON.stringify({management:p.management,operationId:account.id,account:{username:account.username,name:account.name,role:account.role,passwordHash:account.password,managerId:p.managerId}})});db.prepare('INSERT OR IGNORE INTO shared_user_links VALUES (?,?,0)').run(account.id,created.id);const result=await engine.syncUsers();audit(db,user.username,'cuenta_local_publicada',{id:account.id,centralId:created.id});return json(res,200,{ok:true,downloaded:!!result,userSync:engine.state.users});}catch(e){return json(res,e.status||503,{error:e.message});}
    }
    if(url.pathname==='/api/users/download'&&req.method==='POST'){
      admin();const result=await engine.syncUsers();return json(res,result?200:503,result||{error:engine.state.users?.error||'Central no disponible'});
    }
    if(url.pathname==='/api/users/adopt'&&req.method==='POST'){
      admin();const p=await body(req);try{await engine.request('/users/authorize',{method:'POST',body:JSON.stringify({management:p.management})});const feed=await engine.request('/users');if(!feed.payload?.users?.some(u=>u.id===p.centralId))throw Error('La cuenta central ya no está disponible');const result=applyUserFeed(db,feed,device,key,{adoptId:p.centralId});audit(db,user.username,'adopcion_usuario_confirmada',{centralId:p.centralId});return json(res,200,result);}catch(e){return json(res,e.status||503,{error:e.message});}
    }
    if(url.pathname==='/api/users/status'&&req.method==='POST'){
      admin();const p=await body(req);try{await engine.request('/users/status',{method:'POST',body:JSON.stringify({management:p.management,id:p.centralId,active:p.active})});await engine.syncUsers();return json(res,200,{ok:true});}catch(e){return json(res,e.status||503,{error:e.message});}
    }
    if(url.pathname==='/api/sync' && req.method==='POST') {admin();const p=await body(req);if(typeof p.paused==='boolean')engine.state.paused=p.paused;return json(res,200,await engine.tick(true));}
    if(url.pathname==='/api/central') {admin();return json(res,200,scopeSummary(db,user,await engine.request('/summary')));}
    if(url.pathname==='/api/demo' && req.method==='POST') {admin();if(hierarchyEnabled(db))throw Error('Las ventas deben registrarse con la cuenta del cajero'); const p=await body(req);if(!Number.isInteger(p.count)||p.count<1||p.count>100)throw Error('Entre 1 y 100 ventas');const ids=[];for(let i=0;i<p.count;i++)ids.push(saveSale(db,device,user,{items:[{productId:'775000001',quantity:1}],cash:1000},key).id);return json(res,201,{ids});}
    json(res,404,{error:'Ruta no encontrada'});
  },port);
  if(sync)engine.start();return {db,server,engine};
}
if(isMainThread && process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i>=0?process.argv[i+1]:fallback;};
  const file=arg('--config',null),config=file?JSON.parse(readFileSync(resolve(file),'utf8')):null;
  const device=arg('--device',config?.device||'caja-01'),port=Number(arg('--port',config?.port||3100)),central=process.env.CENTRAL_URL||config?.central||'https://127.0.0.1:4100';
  if(!central.startsWith('https://'))throw Error('El arranque normal requiere central HTTPS');
  if(config&&device!==config.device)throw Error('La identidad no puede sobrescribirse desde argumentos');
  const options={port,device,central};if(config){options.path=resolve(config.database);options.caPath=resolve(config.caPath);options.key=deviceSecret(dirname(options.path),device);options.provision=config.provision;}
  const box=await startAsyncBox(options);console.log(`Caja ${device}: http://127.0.0.1:${port} · Central ${central} · SQLite en worker asíncrono`);
  let stopping=false;const shutdown=async()=>{if(stopping)return;stopping=true;await box.close();};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}


