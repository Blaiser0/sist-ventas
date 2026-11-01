import {passwordHash,transaction,audit} from './db.js';
export function validateUserChanges(input,current){
 const username=input.username??current.username,name=input.name??current.name,role=input.role??current.role;
 if(typeof name!=='string'||!name.trim()||name.length>100||!/^[a-zA-Z0-9_-]{3,30}$/.test(username)||!['cajero','administrador'].includes(role))throw Error('Nombre, usuario o rol inválido');
 if(input.password!==undefined&&input.password!==''&&(typeof input.password!=='string'||input.password.length<10||input.password.length>256))throw Error('Contraseña de 10 a 256 caracteres');
 return {username,name:name.trim(),role,password:input.password?passwordHash(input.password):current.password};
}
export function changeLocalUser(db,input,actor,{remove=false}={}){
 return transaction(db,()=>{
  const user=db.prepare('SELECT * FROM users WHERE id=?').get(input.id);if(!user||db.prepare('SELECT user_id FROM deleted_users WHERE user_id=?').get(input.id))throw Error('Usuario no disponible');
  if(db.prepare('SELECT central_id FROM shared_user_links WHERE local_id=?').get(input.id))throw Error('La cuenta compartida debe modificarse en central');
  if(remove&&actor.id===user.id)throw Error('No puedes eliminar tu propia sesión');
  const next=remove?user:validateUserChanges(input,user);
  if(user.active&&user.role==='administrador'&&(remove||next.role!=='administrador')&&db.prepare("SELECT count(*) n FROM users WHERE role='administrador' AND active=1").get().n<=1)throw Error('Debe quedar al menos un administrador activo');
  if(remove){db.prepare('UPDATE users SET active=0 WHERE id=?').run(user.id);db.prepare('INSERT INTO deleted_users VALUES (?,?)').run(user.id,new Date().toISOString());}
  else db.prepare('UPDATE users SET username=?,name=?,role=?,password=? WHERE id=?').run(next.username,next.name,next.role,next.password,user.id);
  audit(db,actor.username,remove?'usuario_local_eliminado':'usuario_local_modificado',{id:user.id,username:next.username,role:next.role});return {ok:true};
 });
}
export function changeSharedUser(db,input,actor,{remove=false}={}){
 return transaction(db,()=>{
  const user=db.prepare('SELECT * FROM shared_users WHERE id=?').get(input.id);if(!user||db.prepare('SELECT central_id FROM shared_user_deletions WHERE central_id=?').get(input.id))throw Error('Usuario compartido no disponible');
  if(remove&&actor.id===user.id)throw Error('No puedes eliminar tu propia cuenta central');
  const next=remove?user:validateUserChanges(input,user);
  if(!remove&&db.prepare('SELECT id FROM users WHERE username=?').get(next.username))throw Error('El nombre está reservado por una cuenta de la central');
  if(remove){db.prepare('UPDATE shared_users SET active=0,version=version+1 WHERE id=?').run(user.id);db.prepare('INSERT INTO shared_user_deletions VALUES (?,?)').run(user.id,new Date().toISOString());}
  else db.prepare('UPDATE shared_users SET username=?,name=?,role=?,password=?,version=version+1 WHERE id=?').run(next.username,next.name,next.role,next.password,user.id);
  audit(db,actor.username,remove?'usuario_compartido_eliminado':'usuario_compartido_modificado',{id:user.id,username:next.username,role:next.role});return {ok:true};
 });
}
