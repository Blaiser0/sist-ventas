import {scopeSummary,scopeInventories} from './panel-scope.js';
import { openDb,secret,audit,transaction } from './db.js';
import { receiveSale } from './domain.js';
import { serve,json,body } from './http.js';
import { pathToFileURL } from 'node:url';
import {networkInterfaces} from 'node:os';
import {X509Certificate} from 'node:crypto';
import {existsSync,readFileSync} from 'node:fs';
import {centralTls} from './tls.js';
import {requireCentralAdmin,createSharedUser,userFeed} from './shared-users.js';
import {changeSharedUser} from './user-management.js';
import {receiveInventory,reportedInventory} from './inventory.js';
import {centralPanel} from './central-panel.js';
import {centralSummary} from './central-summary.js';
import {receiveAllocation} from './cashier-stock.js';
import {requireManage} from './access.js';
import {receiveCatalogEvent,catalogForDevice} from './catalog-sync.js';
export function centralServer({path='data/central.sqlite',key=secret(),port=4100,tls,host='127.0.0.1'}={}) {
  if(host!=='127.0.0.1'&&host!=='localhost'&&!tls)throw Error('La central de red requiere TLS');
  const db=openDb(path);
  const managementFailures=new Map();
  const keyForDevice=id=>{const record=db.prepare('SELECT * FROM device_credentials WHERE device=?').get(id);return record?(record.active?record.sync_key:null):(['caja-01','caja-02'].includes(id)?key:null);};
  const storedKey=id=>db.prepare('SELECT sync_key FROM device_credentials WHERE device=?').get(id)?.sync_key||key;
  const panel=centralPanel(db,{keyForDevice:storedKey});
  const server=serve(async(req,res)=>{
    const url=new URL(req.url,'https://localhost');
    if(await panel.handle(req,res,url))return;
    if(url.pathname==='/summary'&&req.method==='GET'&&req.socket.encrypted&&panel.session(req))return json(res,200,scopeSummary(db,panel.session(req).user,centralSummary(db,storedKey,{filters:url.searchParams})));
    if(req.url==='/health' && req.method==='GET') return json(res,200,{ok:true});
    if(req.url==='/catalog/events'&&req.method==='POST'){
      const input=await body(req),deviceKey=keyForDevice(input.payload?.device);if(!deviceKey||req.headers.authorization!==`Bearer ${deviceKey}`)return json(res,401,{error:'Caja no autorizada para publicar catálogo'});
      try{return json(res,200,receiveCatalogEvent(db,input,deviceKey));}catch(e){audit(db,'sincronizacion','rechazo_catalogo',{id:input.payload?.id,error:e.message});return json(res,409,{error:e.message});}
    }
    if(req.url==='/stock/allocations'&&req.method==='POST'){
      const input=await body(req),deviceKey=keyForDevice(input.payload?.device);if(!deviceKey||req.headers.authorization!==`Bearer ${deviceKey}`)return json(res,401,{error:'Caja no autorizada'});
      try{return json(res,200,receiveAllocation(db,input,deviceKey));}catch(e){return json(res,409,{error:e.message});}
    }
    if(req.url==='/inventory/report'&&req.method==='POST'){
      const data=await body(req),deviceKey=keyForDevice(data.payload?.device);if(!deviceKey||req.headers.authorization!==`Bearer ${deviceKey}`)return json(res,401,{error:'Credencial de inventario no autorizada'});
      try{return json(res,200,receiveInventory(db,data,deviceKey));}catch(e){return json(res,409,{error:e.message});}
    }
    if(req.url==='/sales' && req.method==='POST') {
      const data=await body(req),deviceKey=keyForDevice(data.payload?.device);if(!deviceKey||req.headers.authorization!==`Bearer ${deviceKey}`)return json(res,401,{error:'Credencial de caja no autorizada'});try { const result=receiveSale(db,data,deviceKey); return json(res,200,result); }
      catch(e) { audit(db,'sincronizacion','rechazo',{id:data.payload?.id,error:e.message}); return json(res,409,{error:e.message}); }
    }
    const globalAccess=req.headers.authorization===`Bearer ${key}`,device=req.headers['x-pos-device'];
    if(!globalAccess&&(!device||!keyForDevice(device)||req.headers.authorization!==`Bearer ${keyForDevice(device)}`)) return json(res,401,{error:'Consulta central no autorizada'});
    if(req.url==='/catalog'&&req.method==='GET'){
      if(!device||!keyForDevice(device))return json(res,400,{error:'Falta identidad de caja para consultar catálogo'});
      return json(res,200,catalogForDevice(db,device));
    }
    const inventoryKeys=id=>db.prepare('SELECT sync_key FROM device_credentials WHERE device=?').get(id)?.sync_key||key;
    if(req.url==='/inventory'&&req.method==='GET')return json(res,200,reportedInventory(db,{device:globalAccess?undefined:device,keyForDevice:inventoryKeys}));
    if(req.url==='/users'&&req.method==='GET'){
      if(!device||!keyForDevice(device))return json(res,400,{error:'Falta identidad de caja para descargar usuarios'});
      return json(res,200,userFeed(db,device,keyForDevice(device)));
    }
    if(['/users','/users/authorize','/users/status','/users/update','/users/delete','/users/restore','/inventory'].includes(req.url)&&req.method==='POST'){
      const input=await body(req),failureId=device||'central',failure=managementFailures.get(failureId);
      if(failure?.until>Date.now())return json(res,429,{error:'Demasiados intentos de administración central; espera un minuto'});
      let actor;try{actor=requireCentralAdmin(db,input.management);managementFailures.delete(failureId);}catch(e){const count=(failure?.count||0)+1;managementFailures.set(failureId,{count,until:count>=5?Date.now()+60000:0});return json(res,403,{error:e.message});}
      try{
        if(req.url==='/inventory')return json(res,200,scopeInventories(db,actor,reportedInventory(db,{keyForDevice:inventoryKeys})));
        if(req.url==='/users/authorize')return json(res,200,{authorized:true});
        if(['/users/update','/users/delete','/users/restore'].includes(req.url))return json(res,200,changeSharedUser(db,input,actor,{remove:req.url==='/users/delete',restore:req.url==='/users/restore'}));
        if(req.url==='/users/status'){
          const target=db.prepare('SELECT * FROM shared_users WHERE id=?').get(input.id);if(!target)throw Error('Usuario no encontrado');requireManage(db,actor,target);
          if(![0,1].includes(input.active))throw Error('Estado inválido');transaction(db,()=>{if(db.prepare('SELECT central_id FROM shared_user_deletions WHERE central_id=?').get(input.id))throw Error('La cuenta fue eliminada');const result=db.prepare('UPDATE shared_users SET active=?,version=version+1 WHERE id=?').run(input.active,input.id);if(!result.changes)throw Error('Usuario compartido no encontrado');audit(db,actor.username,'estado_usuario_compartido',{id:input.id,active:input.active});});return json(res,200,{ok:true});
        }
        const account=createSharedUser(db,input,actor);return json(res,201,{id:account.id,username:account.username,version:account.version});
      }catch(e){return json(res,409,{error:e.message});}
    }
    if(url.pathname==='/summary'&&req.method==='GET')return json(res,200,centralSummary(db,storedKey,{device:globalAccess?undefined:device,filters:url.searchParams}));
    json(res,404,{error:'Ruta inexistente'});
  },port,tls,host); return {db,server};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const config=existsSync('config/central.json')?JSON.parse(readFileSync('config/central.json','utf8')):{};
  const host=process.env.CENTRAL_HOST||config.host||'127.0.0.1',port=Number(process.env.CENTRAL_PORT||config.port||4100),tls=centralTls(config);
  centralServer({port,host,tls});
  const certificate=new X509Certificate(tls.cert);
  const addresses=host==='0.0.0.0'?[...new Set(Object.values(networkInterfaces()).flat().filter(n=>n.family==='IPv4'&&!n.internal&&certificate.checkIP(n.address)).map(n=>n.address))]:[host];
  if(!addresses.length)addresses.push('127.0.0.1');
  console.log(`Central TLS escuchando en ${host}:${port}`);
  for(const address of addresses)console.log(`Panel administrativo: https://${address}:${port}/admin/`);
  console.log('Ctrl+C para detener');
}
