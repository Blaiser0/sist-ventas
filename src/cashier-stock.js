import {randomUUID} from 'node:crypto';
import {transaction,sign,verify,audit} from './db.js';
import {canonicalId,hierarchyEnabled,requireManage} from './access.js';

export function cashierCatalog(db,device,user){
 if(!hierarchyEnabled(db)||user.role!=='cajero')return db.prepare('SELECT p.*,s.quantity stock FROM products p JOIN stocks s ON p.id=s.product_id WHERE s.device=? ORDER BY p.name').all(device);
 return db.prepare('SELECT p.*,COALESCE(s.quantity,0) stock FROM products p LEFT JOIN cashier_stocks s ON p.id=s.product_id AND s.device=? AND s.owner=? ORDER BY p.name').all(device,canonicalId(db,user.id));
}
export function allocateStock(db,device,actor,input,key){
 if(!hierarchyEnabled(db))throw Error('Activa primero SuperAdmin y los inventarios por usuario');
 const target=db.prepare("SELECT * FROM users WHERE id=? AND role='cajero' AND active=1").get(input.userId);if(!target)throw Error('Cajero activo no encontrado');requireManage(db,actor,target);
 if(!Number.isSafeInteger(input.quantity)||input.quantity<1||input.quantity>1000000)throw Error('Ingresa una cantidad entera mayor que cero');
 const payload={type:'nexo-stock-allocation-v1',id:randomUUID(),device,owner:canonicalId(db,target.id),productId:input.productId,quantity:input.quantity,actor:canonicalId(db,actor.id),createdAt:new Date().toISOString()};
 return transaction(db,()=>{applyAllocation(db,payload);db.prepare('INSERT INTO stock_allocations VALUES (?,?,?,?,?,?)').run(payload.id,device,payload.owner,JSON.stringify(payload),sign(payload,key),'pendiente');audit(db,actor.username,'stock_asignado',{id:payload.id,owner:payload.owner,productId:payload.productId,quantity:payload.quantity});return {ok:true,id:payload.id};});
}
function applyAllocation(db,p){
 const result=db.prepare('UPDATE stocks SET quantity=quantity-? WHERE device=? AND product_id=? AND quantity>=?').run(p.quantity,p.device,p.productId,p.quantity);if(result.changes!==1)throw Error('La reserva de esta caja no tiene suficientes unidades');
 db.prepare('INSERT INTO cashier_stocks VALUES (?,?,?,?) ON CONFLICT(device,owner,product_id) DO UPDATE SET quantity=quantity+excluded.quantity').run(p.device,p.owner,p.productId,p.quantity);
}
export function receiveAllocation(db,body,key){
 const p=body?.payload;if(!p||!verify(p,body.signature,key)||p.type!=='nexo-stock-allocation-v1'||!Number.isSafeInteger(p.quantity)||p.quantity<1||p.quantity>1000000||typeof p.owner!=='string'||typeof p.id!=='string'||!/^[a-f0-9-]{36}$/i.test(p.id)||!Number.isFinite(Date.parse(p.createdAt)))throw Error('Asignación de stock inválida');
 return transaction(db,()=>{const previous=db.prepare('SELECT signature FROM stock_allocations WHERE id=?').get(p.id);if(previous){if(previous.signature!==body.signature)throw Error('Asignación repetida con contenido diferente');return {accepted:true,id:p.id,duplicate:true};}applyAllocation(db,p);db.prepare('INSERT INTO stock_allocations VALUES (?,?,?,?,?,?)').run(p.id,p.device,p.owner,JSON.stringify(p),body.signature,'sincronizada');audit(db,p.device,'asignacion_stock_recibida',{id:p.id,owner:p.owner});return {accepted:true,id:p.id,duplicate:false};});
}
export function userInventories(db,device){
 return db.prepare('SELECT DISTINCT owner FROM cashier_stocks WHERE device=? ORDER BY owner').all(device).map(({owner})=>{
  const user=db.prepare('SELECT id,username,name FROM users WHERE id=?').get(owner)||db.prepare('SELECT u.id,u.username,u.name FROM users u JOIN shared_user_links l ON l.local_id=u.id WHERE l.central_id=?').get(owner);
  return {owner,managerId:db.prepare('SELECT manager_id FROM account_profiles WHERE account_id=?').get(owner)?.manager_id||null,cashier:user||{id:owner,name:'Cajero'},products:db.prepare('SELECT p.*,s.quantity stock FROM cashier_stocks s JOIN products p ON p.id=s.product_id WHERE s.device=? AND s.owner=? ORDER BY p.name').all(device,owner)};
 });
}
