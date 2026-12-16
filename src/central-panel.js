import {hierarchyEnabled,canManage} from './access.js';
import {scopeInventories,panelUsers} from './panel-scope.js';
import {changeLocalUser} from './user-management.js';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {body,json} from './http.js';
import {requireCentralAdmin,createSharedUser} from './shared-users.js';
import {changeSharedUser} from './user-management.js';
import {audit} from './db.js';
import {reportedInventory} from './inventory.js';

const cookieName='__Host-nexo-central';
const fingerprint=u=>createHash('sha256').update(JSON.stringify([u.id,u.username,u.password,u.role,u.active])).digest('hex');
const publicUser=u=>({id:u.id,username:u.username,name:u.name,role:u.role,active:u.active});
export function centralPanel(db,{keyForDevice,sessionMs=8*3600000}){
  const sessions=new Map(),failures=new Map();
  const assets=new Map([['/admin',['index.html','text/html']],['/admin/',['index.html','text/html']],['/admin/app.js',['app.js','text/javascript']],['/admin/accounts.js',['accounts.js','text/javascript']],['/admin/presentation.js',['presentation.js','text/javascript']],['/admin/style.css',['style.css','text/css']]]);
  function session(req){
    const token=req.headers.cookie?.split(/;\s*/).find(c=>c.startsWith(cookieName+'='))?.slice(cookieName.length+1),s=sessions.get(token);
    if(!s)return null;
    const u=db.prepare(`SELECT * FROM ${s.source} WHERE id=? AND active=1`).get(s.userId);
    const deleted=db.prepare('SELECT user_id FROM deleted_users WHERE user_id=?').get(s.userId)||db.prepare('SELECT central_id FROM shared_user_deletions WHERE central_id=?').get(s.userId);
    if(s.expires<=Date.now()||!u||deleted||!['administrador','superadmin'].includes(u.role)||fingerprint(u)!==s.fingerprint){sessions.delete(token);return null;}
    return {...s,user:u,token};
  }
  return {session,async handle(req,res,url){
    if(url.pathname!=='/'&&!url.pathname.startsWith('/admin'))return false;
    if(!req.socket.encrypted){json(res,403,{error:'El panel central requiere HTTPS'});return true;}
    res.setHeader('Strict-Transport-Security','max-age=31536000');
    res.setHeader('Referrer-Policy','no-referrer');
    const origin=`https://${req.headers.host}`;
    if(req.headers.origin&&req.headers.origin!==origin){json(res,403,{error:'Origen no autorizado'});return true;}
    if(url.pathname==='/'){res.writeHead(302,{Location:'/admin/'});res.end();return true;}
    if(assets.has(url.pathname)&&req.method==='GET'){
      const [file,type]=assets.get(url.pathname);res.writeHead(200,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(readFileSync(new URL('../public/admin/'+file,import.meta.url)));return true;
    }
    if(req.method==='POST'&&!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'Se requiere application/json'});return true;}
    if(url.pathname==='/admin/api/login'&&req.method==='POST'){
      const now=Date.now();for(const [id,f] of failures)if(f.until<=now)failures.delete(id);
      for(const [id,s] of sessions)if(s.expires<=now)sessions.delete(id);
      const id=req.socket.remoteAddress,f=failures.get(id);if(f?.count>=5){json(res,429,{error:'Demasiados intentos. Espera un minuto.'});return true;}
      const input=await body(req);let user;
      try{user=requireCentralAdmin(db,input);if(db.prepare('SELECT user_id FROM deleted_users WHERE user_id=?').get(user.id)||db.prepare('SELECT central_id FROM shared_user_deletions WHERE central_id=?').get(user.id))throw Error('Cuenta eliminada');}
      catch{failures.set(id,{count:(f?.count||0)+1,until:f?.until||now+60000});json(res,401,{error:'Credenciales de administrador central incorrectas'});return true;}
      failures.delete(id);if(sessions.size>=1000){json(res,503,{error:'Límite de sesiones alcanzado'});return true;}
      const source=db.prepare('SELECT id FROM users WHERE id=?').get(user.id)?'users':'shared_users',token=randomBytes(32).toString('hex'),csrf=randomBytes(32).toString('hex');
      sessions.set(token,{userId:user.id,source,fingerprint:fingerprint(user),csrf,expires:now+sessionMs});audit(db,user.username,'inicio_panel_central',{});
      res.setHeader('Set-Cookie',`${cookieName}=${token}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=${Math.floor(sessionMs/1000)}`);json(res,200,{user:publicUser(user),csrf});return true;
    }
    const s=session(req);if(!s){json(res,401,{error:'Inicia sesión como administrador central'});return true;}
    if(req.method!=='GET'&&req.headers['x-csrf-token']!==s.csrf){json(res,403,{error:'Solicitud sin autorización CSRF'});return true;}
    if(url.pathname==='/admin/api/session'&&req.method==='GET'){json(res,200,{user:publicUser(s.user),csrf:s.csrf});return true;}
    if(url.pathname==='/admin/api/logout'&&req.method==='POST'){sessions.delete(s.token);res.setHeader('Set-Cookie',`${cookieName}=; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);json(res,200,{ok:true});return true;}
    if(url.pathname==='/admin/api/inventory'&&req.method==='GET'){json(res,200,scopeInventories(db,s.user,reportedInventory(db,{keyForDevice})));return true;}
    if(url.pathname==='/admin/api/users'&&req.method==='GET'){
      json(res,200,{users:panelUsers(db,s.user),independentStock:hierarchyEnabled(db)});return true;
    }
    if(url.pathname==='/admin/api/users'&&req.method==='POST'){
      const input=await body(req);try{
        let result;
        if(input.action==='create'){const u=createSharedUser(db,{account:input.account},s.user);result={user:publicUser(u)};}
        else if(['update','delete','restore'].includes(input.action)){
          const shared=db.prepare('SELECT id FROM shared_users WHERE id=?').get(input.id),change=shared?changeSharedUser:changeLocalUser;
          result=change(db,input,s.user,{remove:input.action==='delete',restore:input.action==='restore'});
        }
        else throw Error('Acción de usuarios no válida');
        json(res,200,result);
      }catch(e){json(res,409,{error:e.message});}return true;
    }
    json(res,404,{error:'Ruta administrativa inexistente'});return true;
  }};
}
