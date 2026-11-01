import { openDb,secret,audit,transaction } from './db.js';
import { receiveSale,sales } from './domain.js';
import { serve,json,body } from './http.js';
import { pathToFileURL } from 'node:url';
import {centralTls} from './tls.js';
import {requireCentralAdmin,createSharedUser,userFeed} from './shared-users.js';
import {changeSharedUser} from './user-management.js';
import {receiveInventory,reportedInventory} from './inventory.js';
export function centralServer({path='data/central.sqlite',key=secret(),port=4100,tls,host='127.0.0.1'}={}) {
  if(host!=='127.0.0.1'&&host!=='localhost'&&!tls)throw Error('La central de red requiere TLS');
  const db=openDb(path);
  const managementFailures=new Map();
  const keyForDevice=id=>{const record=db.prepare('SELECT * FROM device_credentials WHERE device=?').get(id);return record?(record.active?record.sync_key:null):(['caja-01','caja-02'].includes(id)?key:null);};
  const server=serve(async(req,res)=>{
    if(req.url==='/health' && req.method==='GET') return json(res,200,{ok:true});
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
    const inventoryKeys=id=>db.prepare('SELECT sync_key FROM device_credentials WHERE device=?').get(id)?.sync_key||key;
    if(req.url==='/inventory'&&req.method==='GET')return json(res,200,reportedInventory(db,{device:globalAccess?undefined:device,keyForDevice:inventoryKeys}));
    if(req.url==='/users'&&req.method==='GET'){
      if(!device||!keyForDevice(device))return json(res,400,{error:'Falta identidad de caja para descargar usuarios'});
      return json(res,200,userFeed(db,device,keyForDevice(device)));
    }
    if(['/users','/users/authorize','/users/status','/users/update','/users/delete','/inventory'].includes(req.url)&&req.method==='POST'){
      const input=await body(req),failureId=device||'central',failure=managementFailures.get(failureId);
      if(failure?.until>Date.now())return json(res,429,{error:'Demasiados intentos de administración central; espera un minuto'});
      let actor;try{actor=requireCentralAdmin(db,input.management);managementFailures.delete(failureId);}catch(e){const count=(failure?.count||0)+1;managementFailures.set(failureId,{count,until:count>=5?Date.now()+60000:0});return json(res,403,{error:e.message});}
      try{
        if(req.url==='/inventory')return json(res,200,reportedInventory(db,{keyForDevice:inventoryKeys}));
        if(req.url==='/users/authorize')return json(res,200,{authorized:true});
        if(req.url==='/users/update'||req.url==='/users/delete')return json(res,200,changeSharedUser(db,input,actor,{remove:req.url==='/users/delete'}));
        if(req.url==='/users/status'){
          if(![0,1].includes(input.active))throw Error('Estado inválido');transaction(db,()=>{if(db.prepare('SELECT central_id FROM shared_user_deletions WHERE central_id=?').get(input.id))throw Error('La cuenta fue eliminada');const result=db.prepare('UPDATE shared_users SET active=?,version=version+1 WHERE id=?').run(input.active,input.id);if(!result.changes)throw Error('Usuario compartido no encontrado');audit(db,actor.username,'estado_usuario_compartido',{id:input.id,active:input.active});});return json(res,200,{ok:true});
        }
        const account=createSharedUser(db,input,actor);return json(res,201,{id:account.id,username:account.username,version:account.version});
      }catch(e){return json(res,409,{error:e.message});}
    }
    if(req.url==='/summary') {const history=sales(db,id=>db.prepare('SELECT sync_key FROM device_credentials WHERE device=?').get(id)?.sync_key||key);return json(res,200,{sales:globalAccess?history:history.filter(s=>s.device===device),registers:globalAccess?db.prepare('SELECT * FROM registers').all():db.prepare('SELECT * FROM registers WHERE id=?').all(device),branches:db.prepare('SELECT * FROM branches').all(),audit:globalAccess?db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all():[],scope:globalAccess?'cadena':'caja'});}
    json(res,404,{error:'Ruta inexistente'});
  },port,tls,host); return {db,server};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) { const host=process.env.CENTRAL_HOST||'127.0.0.1',port=Number(process.env.CENTRAL_PORT||4100);centralServer({port,host,tls:centralTls()}); console.log(`Central TLS escuchando en ${host}:${port} · Ctrl+C para detener`); }
