export const hierarchyEnabled=db=>db.prepare("SELECT value FROM settings WHERE name='user_stock_v1'").get()?.value==='1';
export const canonicalId=(db,id)=>db.prepare('SELECT central_id FROM shared_user_links WHERE local_id=?').get(id)?.central_id||id;
export const managerOf=(db,id)=>db.prepare('SELECT manager_id FROM account_profiles WHERE account_id=?').get(canonicalId(db,id))?.manager_id||null;
export function managedIds(db,actor){return new Set(db.prepare('SELECT account_id FROM account_profiles WHERE manager_id=?').all(canonicalId(db,actor.id)).map(x=>x.account_id));}
export function canManage(db,actor,target){
 if(!hierarchyEnabled(db))return actor.role==='administrador'||actor.role==='superadmin';
 return actor.role==='superadmin'||(actor.role==='administrador'&&target.role==='cajero'&&managerOf(db,target.id)===canonicalId(db,actor.id));
}
export function requireManage(db,actor,target){if(!canManage(db,actor,target))throw Error('No tienes permiso para administrar esta cuenta');}
export function managerFor(db,actor,role,requested,current){
 if(!hierarchyEnabled(db))return requested||current||null;
 if(role==='superadmin')throw Error('SuperAdmin se administra mediante la herramienta de configuración');
 if(actor.role!=='superadmin'&&role!=='cajero')throw Error('Solo SuperAdmin puede crear o modificar administradores');
 if(role!=='cajero')return null;
 const id=actor.role==='superadmin'?(requested||current):canonicalId(db,actor.id);
 const manager=db.prepare("SELECT id FROM users WHERE id=? AND role='administrador' AND active=1").get(id)||db.prepare("SELECT u.id FROM users u JOIN shared_user_links l ON l.local_id=u.id WHERE l.central_id=? AND u.role='administrador' AND u.active=1").get(id)||db.prepare("SELECT id FROM shared_users WHERE id=? AND role='administrador' AND active=1").get(id);
 if(!manager)throw Error('Selecciona un administrador activo para el cajero');
 return id;
}
export function saveManager(db,id,manager){db.prepare('INSERT INTO account_profiles VALUES (?,?) ON CONFLICT(account_id) DO UPDATE SET manager_id=excluded.manager_id').run(id,manager);}
export function visibleSale(db,actor,s){return !hierarchyEnabled(db)||actor.role==='superadmin'||(actor.role==='cajero'?canonicalId(db,s.cashier.id)===canonicalId(db,actor.id):managedIds(db,actor).has(canonicalId(db,s.cashier.id)));}
