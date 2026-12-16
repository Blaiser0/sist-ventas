import {openDb,transaction,audit} from '../src/db.js';
const args=process.argv.slice(2),username=args[args.indexOf('--username')+1],path=args.includes('--database')?args[args.indexOf('--database')+1]:'data/central.sqlite';
if(!args.includes('--username')||!username)throw Error('Uso: npm run superadmin -- --username admin');
const db=openDb(path);
try{
 const user=db.prepare('SELECT * FROM users WHERE username=? AND active=1').get(username);
 if(!user||!['administrador','superadmin'].includes(user.role))throw Error('Selecciona un administrador propio de la central que esté activo');
 transaction(db,()=>{db.prepare("UPDATE users SET role='superadmin' WHERE id=?").run(user.id);db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1') ON CONFLICT(name) DO UPDATE SET value='1'").run();audit(db,user.username,'superadmin_habilitado',{id:user.id});});
 console.log(`SuperAdmin habilitado: ${username}. Conserva su contraseña actual. Reinicia central y actualiza todas las cajas. El stock existente queda como reserva para asignar a cada cajero.`);
}finally{db.close();}
