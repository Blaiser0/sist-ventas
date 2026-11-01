import {transaction,audit} from './db.js';
export const validId=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value);
export function provisionRegister(db,{device,branch,branchName,registerName,stock=1000}){
 if(!validId(device)||!validId(branch)||!branchName?.trim()||!Number.isSafeInteger(stock)||stock<0||stock>1000000)throw Error('Configuración de sucursal/caja inválida');
 return transaction(db,()=>{
  const previous=db.prepare('SELECT * FROM registers WHERE id=?').get(device);if(previous&&previous.branch_id!==branch)throw Error('No se puede reasignar una caja existente a otra sucursal');
  db.prepare('INSERT OR IGNORE INTO branches VALUES (?,?)').run(branch,branchName);
  db.prepare('INSERT OR IGNORE INTO registers VALUES (?,?,?)').run(device,branch,registerName||device);
  for(const {id} of db.prepare('SELECT id FROM products').all())db.prepare('INSERT OR IGNORE INTO stocks VALUES (?,?,?)').run(device,id,stock);
  audit(db,'provisionamiento','caja_configurada',{device,branch,stock});
 });
}
export function bindLocalIdentity(db,device){
 const previous=db.prepare("SELECT value FROM settings WHERE name='local_device'").get();if(previous&&previous.value!==device)throw Error('Esta base pertenece a otra caja; usa un archivo independiente');
 const different=db.prepare('SELECT device FROM sales WHERE device<>? LIMIT 1').get(device);if(different)throw Error('La base contiene ventas de otra caja');
 db.prepare("INSERT OR IGNORE INTO settings VALUES ('local_device',?)").run(device);
}
