import {randomUUID} from 'node:crypto';
import {passwordHash,checkPassword,transaction,audit,sign,verify} from './db.js';
import {managerFor,saveManager,hierarchyEnabled} from './access.js';

const usernamePattern=/^[a-zA-Z0-9_-]{3,30}$/;
const hashPattern=/^[a-f0-9]{32}:[a-f0-9]{128}$/;
export function requireCentralAdmin(db,management){
  if(!management||typeof management.username!=='string'||typeof management.password!=='string'||management.password.length>256)throw Error('Ingresa las credenciales de un administrador de la central');
  const user=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(management.username)||db.prepare('SELECT * FROM shared_users WHERE username=? AND active=1').get(management.username);
  if(!user||!['administrador','superadmin'].includes(user.role)||!checkPassword(management.password,user.password))throw Error('Administrador central no autorizado');
  return user;
}
export function createSharedUser(db,input,actor){
  const p=input.account;
  if(!p||!usernamePattern.test(p.username)||typeof p.name!=='string'||!p.name.trim()||p.name.length>100||!['cajero','administrador'].includes(p.role))throw Error('Datos de usuario compartido inválidos');
  const manager=managerFor(db,actor,p.role,p.managerId);
  if(db.prepare('SELECT id FROM users WHERE username=?').get(p.username))throw Error('El nombre está reservado por una cuenta propia de la central');
  const existing=db.prepare('SELECT * FROM shared_users WHERE username=?').get(p.username);
  // Publicar de nuevo la misma cuenta es idempotente; nunca reemplaza otra.
  if(existing){if(input.operationId&&existing.id===input.operationId&&existing.name===p.name.trim()&&existing.role===p.role&&((p.passwordHash&&existing.password===p.passwordHash)||(typeof p.password==='string'&&checkPassword(p.password,existing.password))))return existing;throw Error('Ya existe una cuenta compartida con ese usuario; no se reemplazó su contraseña');}
  let hash;
  if(p.passwordHash!==undefined){if(!hashPattern.test(p.passwordHash))throw Error('Hash de cuenta local inválido');hash=p.passwordHash;}
  else{if(typeof p.password!=='string'||p.password.length<10||p.password.length>256)throw Error('Contraseña de 10 a 256 caracteres');hash=passwordHash(p.password);}
  const id=input.operationId||randomUUID();if(!/^[a-f0-9-]{36}$/i.test(id))throw Error('Identificador inválido');
  return transaction(db,()=>{db.prepare('INSERT INTO shared_users VALUES (?,?,?,?,?,1,1)').run(id,p.username,p.name.trim(),hash,p.role);saveManager(db,id,manager);audit(db,actor.username,'usuario_compartido_creado',{id,username:p.username,role:p.role});return db.prepare('SELECT * FROM shared_users WHERE id=?').get(id);});
}
export function userFeed(db,device,key){
  const payload={type:'nexo-users-v1',device,independentStock:hierarchyEnabled(db),users:db.prepare('SELECT u.*,p.manager_id managerId,CASE WHEN d.central_id IS NULL THEN 0 ELSE 1 END deleted FROM shared_users u LEFT JOIN shared_user_deletions d ON d.central_id=u.id LEFT JOIN account_profiles p ON p.account_id=u.id ORDER BY username').all()};
  return {payload,signature:sign(payload,key)};
}
export function applyUserFeed(db,feed,device,key,{adoptId}={}){
  const p=feed?.payload;
  if(!p||!verify(p,feed.signature,key)||p.type!=='nexo-users-v1'||p.device!==device||!Array.isArray(p.users)||p.users.length>5000)throw Error('Directorio de usuarios no auténtico');
  const ids=new Set(),names=new Set();
  for(const u of p.users){if(!u||typeof u.id!=='string'||!usernamePattern.test(u.username)||ids.has(u.id)||names.has(u.username)||!hashPattern.test(u.password)||typeof u.name!=='string'||u.name.length>100||!['cajero','administrador'].includes(u.role)||![0,1].includes(u.active)||![0,1].includes(u.deleted??0)||(u.deleted&&u.active)||!Number.isSafeInteger(u.version)||u.version<1)throw Error('Directorio de usuarios inválido');ids.add(u.id);names.add(u.username);}
  return transaction(db,()=>{
    if(p.independentStock)db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1') ON CONFLICT(name) DO UPDATE SET value='1'").run();
    if(p.independentStock){const initial=db.prepare("SELECT id FROM users WHERE role='administrador' AND active=1 ORDER BY username LIMIT 1").get();if(initial)for(const u of db.prepare("SELECT u.id FROM users u WHERE u.role='cajero' AND NOT EXISTS(SELECT 1 FROM shared_user_links l WHERE l.local_id=u.id) AND NOT EXISTS(SELECT 1 FROM account_profiles p WHERE p.account_id=u.id)").all())saveManager(db,u.id,initial.id);}
    let updated=0,conflicts=0;
    for(const u of p.users){
      if(u.managerId!==null&&u.managerId!==undefined&&typeof u.managerId!=='string')throw Error('Administrador relacionado inválido');
      saveManager(db,u.id,u.managerId||null);
      let link=db.prepare('SELECT * FROM shared_user_links WHERE central_id=?').get(u.id);
      if(link&&u.version<link.version)throw Error('Versión antigua de usuario rechazada');
      const named=db.prepare('SELECT * FROM users WHERE username=?').get(u.username);
      if(link&&link.version===u.version&&named?.id===link.local_id&&named.password===u.password&&named.name===u.name&&named.role===u.role&&named.active===u.active&&!!u.deleted===!!db.prepare('SELECT user_id FROM deleted_users WHERE user_id=?').get(link.local_id))continue;
      if(!link&&named){
        if(adoptId===u.id){db.prepare('INSERT INTO shared_user_links VALUES (?,?,?)').run(named.id,u.id,0);if(!u.deleted)db.prepare('DELETE FROM deleted_users WHERE user_id=?').run(named.id);link={local_id:named.id,version:0};audit(db,'administrador','cuenta_local_adoptada',{username:u.username,centralId:u.id});}
        else{db.prepare('INSERT INTO user_conflicts VALUES (?,?,?,?) ON CONFLICT(username) DO UPDATE SET central_id=excluded.central_id,reason=excluded.reason,created_at=excluded.created_at').run(u.username,u.id,'Existe una cuenta local con el mismo nombre; requiere adopción explícita',new Date().toISOString());conflicts++;continue;}
      }
      if(link){if(named&&named.id!==link.local_id){db.prepare('INSERT INTO user_conflicts VALUES (?,?,?,?) ON CONFLICT(username) DO UPDATE SET central_id=excluded.central_id,reason=excluded.reason,created_at=excluded.created_at').run(u.username,u.id,'Renombrado central coincide con otra cuenta local; modifica el nombre central',new Date().toISOString());conflicts++;continue;}db.prepare('UPDATE users SET username=?,name=?,password=?,role=?,active=? WHERE id=?').run(u.username,u.name,u.password,u.role,u.active,link.local_id);db.prepare('UPDATE shared_user_links SET version=? WHERE central_id=?').run(u.version,u.id);}
      else{db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(u.id,u.username,u.name,u.password,u.role,u.active);db.prepare('INSERT INTO shared_user_links VALUES (?,?,?)').run(u.id,u.id,u.version);}
      if(u.deleted)db.prepare('INSERT OR IGNORE INTO deleted_users VALUES (?,?)').run(link?.local_id||u.id,new Date().toISOString());
      else db.prepare('DELETE FROM deleted_users WHERE user_id=?').run(link?.local_id||u.id);
      db.prepare('DELETE FROM user_conflicts WHERE central_id=?').run(u.id);updated++;
    }
    if(updated)audit(db,'motor','directorio_usuarios_actualizado',{updated,conflicts});return {updated,conflicts};
  });
}
