import {randomUUID} from 'node:crypto';
import {transaction,sign,verify,audit,money} from './db.js';
import {validId} from './topology.js';
import {assertSaleIntegrity} from './domain.js';

export const productMetadata=p=>p?{id:p.id,barcode:p.barcode,name:p.name,category:p.category,price:p.price,active:p.active}:null;
const same=(a,b)=>JSON.stringify(productMetadata(a))===JSON.stringify(productMetadata(b));
function validProduct(p){return p&&typeof p.id==='string'&&p.id.length>0&&p.id.length<=100&&typeof p.barcode==='string'&&p.barcode.trim().length>0&&p.barcode.length<=64&&typeof p.name==='string'&&p.name.trim().length>0&&p.name.length<=100&&typeof p.category==='string'&&p.category.trim().length>0&&p.category.length<=100&&Number.isSafeInteger(p.price)&&p.price>=0&&p.price<=100000000&&[0,1].includes(p.active);}
function queueEvent(db,device,product,base,stockDelta,actor,key,{bootstrap=false}={}){
 const sequence=Number(db.prepare("SELECT value FROM settings WHERE name='catalog_sequence'").get()?.value||0)+1;
 db.prepare("INSERT INTO settings VALUES ('catalog_sequence',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(String(sequence));
 const payload={type:'nexo-catalog-v1',id:randomUUID(),device,sequence,product:productMetadata(product),base:productMetadata(base),stockDelta,actor,createdAt:new Date().toISOString(),...(bootstrap?{bootstrap:true}:{})};
 db.prepare('INSERT INTO catalog_events(id,device,sequence,product_id,payload,signature,status,priority) VALUES (?,?,?,?,?,?,?,?)').run(payload.id,device,sequence,product.id,JSON.stringify(payload),sign(payload,key),'pendiente',bootstrap?1:0);
 return payload;
}
export function saveLocalProduct(db,device,actor,input,key){
 if(!['administrador','superadmin'].includes(actor.role))throw Error('Solo un administrador puede guardar productos');
 const product={id:input.id||randomUUID(),barcode:input.barcode?.trim(),name:input.name?.trim(),category:input.category?.trim(),price:input.price,active:input.active};
 if(!validProduct(product)||!Number.isSafeInteger(input.stock)||input.stock<0||input.stock>1000000)throw Error('Datos de producto o stock inválidos');money(product.price);
 return transaction(db,()=>{
  const previous=db.prepare('SELECT * FROM products WHERE id=?').get(product.id),oldStock=db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get(device,product.id)?.quantity||0;
  const duplicate=db.prepare('SELECT id FROM products WHERE barcode=? AND id<>?').get(product.barcode,product.id);if(duplicate)throw Error('Ya existe un producto con ese código de barras');
  db.prepare('INSERT OR IGNORE INTO categories VALUES (?)').run(product.category);
  db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET barcode=excluded.barcode,name=excluded.name,category=excluded.category,price=excluded.price,active=excluded.active').run(product.id,product.barcode,product.name,product.category,product.price,product.active);
  db.prepare('INSERT INTO stocks VALUES (?,?,?) ON CONFLICT(device,product_id) DO UPDATE SET quantity=excluded.quantity').run(device,product.id,input.stock);
  db.prepare('INSERT INTO movements VALUES (?,NULL,?,?,?,?,?)').run(randomUUID(),device,product.id,input.stock-oldStock,'ajuste administrativo: '+String(input.reason||'edición de catálogo').slice(0,200),new Date().toISOString());
  const queued=!same(previous,product)||input.stock!==oldStock||!previous;
  if(queued)queueEvent(db,device,product,previous,input.stock-oldStock,{id:actor.id,username:actor.username},key);
  audit(db,actor.username,'producto_actualizado',{id:product.id,old:oldStock,stock:input.stock,catalogQueued:queued});return {ok:true,id:product.id,queued};
 });
}
export function catalogForDevice(db,device){return {device,products:db.prepare('SELECT p.*,s.quantity stock FROM products p LEFT JOIN stocks s ON s.product_id=p.id AND s.device=? ORDER BY p.id').all(device)};}
export function receiveCatalogEvent(db,body,key){
 const p=body?.payload;if(!p||!verify(p,body.signature,key)||p.type!=='nexo-catalog-v1'||!validId(p.device)||!/^[a-f0-9-]{36}$/i.test(p.id)||!Number.isSafeInteger(p.sequence)||p.sequence<1||!validProduct(p.product)||(p.base!==null&&(!validProduct(p.base)||p.base.id!==p.product.id))||!Number.isSafeInteger(p.stockDelta)||Math.abs(p.stockDelta)>100000000||!Number.isFinite(Date.parse(p.createdAt)))throw Error('Cambio de catálogo inválido o firma incorrecta');
 return transaction(db,()=>{
  const previous=db.prepare('SELECT signature FROM catalog_events WHERE id=?').get(p.id);if(previous){if(previous.signature!==body.signature)throw Error('Cambio repetido con contenido diferente');return {id:p.id,accepted:true,duplicate:true};}
  if(!db.prepare('SELECT id FROM registers WHERE id=?').get(p.device))throw Error('Caja no autorizada');
  const current=db.prepare('SELECT * FROM products WHERE id=?').get(p.product.id),collision=db.prepare('SELECT id FROM products WHERE barcode=? AND id<>?').get(p.product.barcode,p.product.id);
  if(collision)throw Error('El código de barras ya pertenece a otro producto en central; requiere revisión administrativa');
  if(p.base===null&&current)throw Error('El producto ya existe en central con otro historial; requiere revisión');
  if(p.base!==null&&(!current||!same(current,p.base)))throw Error('El catálogo cambió en central o falta su versión anterior; no se sobrescribió');
  const old=db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get(p.device,p.product.id)?.quantity||0;
  if(!Number.isSafeInteger(old+p.stockDelta)||old+p.stockDelta<0)throw Error('El ajuste dejaría la reserva central negativa; requiere revisión');
  db.prepare('INSERT OR IGNORE INTO categories VALUES (?)').run(p.product.category);
  db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET barcode=excluded.barcode,name=excluded.name,category=excluded.category,price=excluded.price,active=excluded.active').run(p.product.id,p.product.barcode,p.product.name,p.product.category,p.product.price,p.product.active);
  db.prepare('INSERT INTO stocks VALUES (?,?,?) ON CONFLICT(device,product_id) DO UPDATE SET quantity=excluded.quantity').run(p.device,p.product.id,old+p.stockDelta);
  db.prepare('INSERT INTO catalog_events(id,device,sequence,product_id,payload,signature,status,priority) VALUES (?,?,?,?,?,?,?,?)').run(p.id,p.device,p.sequence,p.product.id,JSON.stringify(p),body.signature,'sincronizada',p.bootstrap?1:0);
  audit(db,p.device,'catalogo_recibido',{id:p.id,productId:p.product.id,stockDelta:p.stockDelta});return {id:p.id,accepted:true,duplicate:false};
 });
}

// Recupera productos anteriores a esta cola, con una edición administrativa
// registrada. Reconstruye solo reservas que aún no existen en central.
export function backfillLegacyProducts(db,device,key,remote){
 if(remote?.device!==device||!Array.isArray(remote.products))throw Error('Respuesta de catálogo central inválida');
 return transaction(db,()=>{
  const remoteMap=new Map(remote.products.map(p=>[p.id,p])),audited=new Set();
  for(const row of db.prepare("SELECT detail FROM audit WHERE action='producto_actualizado'").all()){try{audited.add(JSON.parse(row.detail).id);}catch{}}
  const pendingSales=db.prepare('SELECT s.* FROM sales s JOIN outbox o ON o.sale_id=s.id WHERE s.device=?').all(device),grants=db.prepare('SELECT * FROM stock_allocations WHERE device=?').all(device);
  let created=0;
  for(const product of db.prepare('SELECT p.*,s.quantity stock FROM products p JOIN stocks s ON s.product_id=p.id WHERE s.device=?').all(device)){
   if(!audited.has(product.id))continue;
   const central=remoteMap.get(product.id);if(central&&central.stock!==null&&central.stock!==undefined)continue;
   const events=db.prepare('SELECT * FROM catalog_events WHERE device=? AND product_id=? ORDER BY sequence').all(device,product.id);
   if(events.some(e=>e.status==='sincronizada'||e.priority===1))continue;
   const changes=events.map(e=>{const p=JSON.parse(e.payload);if(!verify(p,e.signature,key))throw Error('Cambio de catálogo local alterado');return p;});
   if(changes.some(p=>p.base===null))continue;
   const initialProduct=changes[0]?.base||productMetadata(product);if(central&&!same(central,initialProduct))continue;
   let reserve=product.stock-changes.reduce((n,p)=>n+p.stockDelta,0),valid=true;
   for(const sale of pendingSales){const p=assertSaleIntegrity(db,sale,key);if(!p.stockOwner)reserve+=p.items.filter(i=>i.productId===product.id).reduce((n,i)=>n+i.quantity,0);}
   for(const grant of grants){const p=JSON.parse(grant.payload);if(p.productId!==product.id)continue;if(!verify(p,grant.signature,key))throw Error('Asignación local alterada');if(grant.status==='sincronizada'){valid=false;break;}reserve+=p.quantity;}
   if(!valid||!Number.isSafeInteger(reserve)||reserve<0||reserve>100000000)continue;
   queueEvent(db,device,initialProduct,central?initialProduct:null,reserve,{id:'recuperacion',username:'motor'},key,{bootstrap:true});created++;
   audit(db,'motor','producto_anterior_encolado',{productId:product.id,reserve});
  }
  return {created};
 });
}
