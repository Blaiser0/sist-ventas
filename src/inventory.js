import {transaction,verify} from './db.js';
import {validId} from './topology.js';
import {userInventories} from './cashier-stock.js';
import {hierarchyEnabled} from './access.js';

export function captureInventory(db,device,{advance=false}={}){
  return transaction(db,()=>{
    const box=db.prepare('SELECT r.id,r.name,b.id branch,b.name branchName FROM registers r JOIN branches b ON b.id=r.branch_id WHERE r.id=?').get(device);if(!box)throw Error('Caja desconocida');
    let sequence=Number(db.prepare("SELECT value FROM settings WHERE name='inventory_sequence'").get()?.value||0);
    if(advance){sequence++;db.prepare("INSERT INTO settings VALUES ('inventory_sequence',?) ON CONFLICT(name) DO UPDATE SET value=excluded.value").run(String(sequence));}
    const cashiers=db.prepare("SELECT id,username,name FROM users u WHERE role='cajero' AND active=1 AND NOT EXISTS (SELECT 1 FROM deleted_users d WHERE d.user_id=u.id) ORDER BY name").all();
    const lastId=db.prepare("SELECT value FROM settings WHERE name='last_cashier'").get()?.value;
    const products=db.prepare('SELECT p.id,p.barcode,p.name,p.category,p.price,p.active,s.quantity stock FROM stocks s JOIN products p ON p.id=s.product_id WHERE s.device=? ORDER BY p.name').all(device);
    return {type:'nexo-inventory-v1',device,branch:box.branch,branchName:box.branchName,registerName:box.name,sequence,capturedAt:new Date().toISOString(),cashiers,lastCashier:cashiers.find(c=>c.id===lastId)||null,pendingSales:db.prepare('SELECT count(*) n FROM outbox').get().n,products,...(hierarchyEnabled(db)?{cashierInventories:userInventories(db,device)}:{})};
  });
}
export function receiveInventory(db,body,key){
  const p=body?.payload;if(!p||!verify(p,body.signature,key)||p.type!=='nexo-inventory-v1'||!validId(p.device)||!validId(p.branch)||!Number.isSafeInteger(p.sequence)||p.sequence<1||!Number.isFinite(Date.parse(p.capturedAt))||!Number.isSafeInteger(p.pendingSales)||p.pendingSales<0||!Array.isArray(p.products)||p.products.length>5000||!Array.isArray(p.cashiers)||p.cashiers.length>5000)throw Error('Reporte de inventario inválido o firma incorrecta');
  const seen=new Set();for(const item of p.products){if(!item||typeof item.id!=='string'||seen.has(item.id)||typeof item.name!=='string'||item.name.length>1000||typeof item.barcode!=='string'||typeof item.category!=='string'||!Number.isSafeInteger(item.stock)||item.stock<0||!Number.isSafeInteger(item.price)||item.price<0||![0,1].includes(item.active))throw Error('Producto de inventario inválido');seen.add(item.id);}
  if(p.cashierInventories!==undefined){if(!Array.isArray(p.cashierInventories)||p.cashierInventories.length>5000)throw Error('Inventarios de cajero inválidos');const owners=new Set();for(const inv of p.cashierInventories){if(!inv||typeof inv.owner!=='string'||owners.has(inv.owner)||typeof inv.cashier?.name!=='string'||!Array.isArray(inv.products)||inv.products.length>5000)throw Error('Inventario de cajero inválido');owners.add(inv.owner);for(const item of inv.products)if(typeof item.name!=='string'||typeof item.barcode!=='string'||!Number.isSafeInteger(item.stock)||item.stock<0)throw Error('Stock de cajero inválido');}}
  for(const c of [...p.cashiers,...(p.lastCashier?[p.lastCashier]:[])])if(!c||typeof c.id!=='string'||typeof c.name!=='string'||typeof c.username!=='string'||c.name.length>1000||c.username.length>100)throw Error('Cajero de inventario inválido');
  const register=db.prepare('SELECT branch_id FROM registers WHERE id=?').get(p.device);if(!register||register.branch_id!==p.branch)throw Error('La sucursal no corresponde a la caja');
  return transaction(db,()=>{
    const previous=db.prepare('SELECT * FROM inventory_reports WHERE device=?').get(p.device);
    if(previous&&p.sequence<previous.sequence)throw Error('Reporte de inventario antiguo');
    if(previous&&p.sequence===previous.sequence){if(previous.signature!==body.signature)throw Error('Secuencia de inventario reutilizada con contenido diferente');return {accepted:true,sequence:p.sequence,device:p.device,duplicate:true};}
    // Es una observación de la caja, no una orden de sobrescribir el stock
    // conciliado en central. Las diferencias quedan visibles para revisión.
    db.prepare('INSERT INTO inventory_reports VALUES (?,?,?,?,?) ON CONFLICT(device) DO UPDATE SET sequence=excluded.sequence,payload=excluded.payload,signature=excluded.signature,received_at=excluded.received_at').run(p.device,p.sequence,JSON.stringify(p),body.signature,new Date().toISOString());
    return {accepted:true,device:p.device,sequence:p.sequence,duplicate:false};
  });
}
export function reportedInventory(db,{device,keyForDevice}={}){
  const rows=device?db.prepare('SELECT * FROM inventory_reports WHERE device=?').all(device):db.prepare('SELECT * FROM inventory_reports ORDER BY device').all();
  const boxes=rows.map(row=>{
    const p=JSON.parse(row.payload),key=keyForDevice?.(row.device);if(keyForDevice&&(!key||!verify(p,row.signature,key)))throw Error('Firma de inventario almacenado inválida');
    const register=db.prepare('SELECT r.name,b.name branchName FROM registers r JOIN branches b ON b.id=r.branch_id WHERE r.id=?').get(row.device);
    return {...p,registerName:register.name,branchName:register.branchName,receivedAt:row.received_at,source:'central',products:p.products.map(item=>{const stock=db.prepare('SELECT quantity FROM stocks WHERE device=? AND product_id=?').get(row.device,item.id)?.quantity;return {...item,centralStock:stock??null,difference:stock===undefined?null:item.stock-stock};})};
  });
  return {scope:device?'caja':'cadena',boxes,unreportedRegisters:device?0:db.prepare('SELECT count(*) n FROM registers r WHERE NOT EXISTS (SELECT 1 FROM inventory_reports i WHERE i.device=r.id)').get().n,queriedAt:new Date().toISOString()};
}
export async function inventoryForAdmin(db,engine,device,owner,{management}={}){
  let central,connected=false,error=null,cached=false;
  try{
    central=management?await engine.request('/inventory',{method:'POST',body:JSON.stringify({management})}):await engine.request('/inventory');connected=true;
    db.prepare('INSERT INTO inventory_cache VALUES (?,?,?) ON CONFLICT(owner) DO UPDATE SET payload=excluded.payload,received_at=excluded.received_at').run(owner,JSON.stringify(central),new Date().toISOString());
  }catch(e){
    if(management&&[401,403,429].includes(e.status))throw e;
    error=e.message;const previous=db.prepare('SELECT payload FROM inventory_cache WHERE owner=?').get(owner);central=previous?JSON.parse(previous.payload):{scope:'local',boxes:[],unreportedRegisters:0};cached=!!previous;
  }
  const local={...captureInventory(db,device),source:'local',receivedAt:null};
  return {...central,connected,error,cached,boxes:[local,...central.boxes.filter(box=>box.device!==device)]};
}
