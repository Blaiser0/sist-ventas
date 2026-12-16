import { randomUUID } from 'node:crypto';
import { transaction, sign, verify, money, audit } from './db.js';
import {validId} from './topology.js';
import {canonicalId,hierarchyEnabled} from './access.js';
import {cashierCatalog} from './cashier-stock.js';
import {normalizeReceipt} from '../public/receipt-fields.js';

export function catalog(db,device) { return db.prepare('SELECT p.*,s.quantity stock FROM products p JOIN stocks s ON p.id=s.product_id WHERE s.device=? ORDER BY p.name').all(device); }
export function validateSale(p) {
  if(p?.receipt!==undefined){const receipt=normalizeReceipt(p.receipt);if(p.customer!==undefined&&p.customer!==receipt.name)throw Error('Datos de cliente incoherentes');}
  if(p?.customer!==undefined && (typeof p.customer!=='string'||p.customer.length>100)) throw Error('Nombre de cliente inválido');
  if (!p || !/^[0-9a-f-]{36}$/i.test(p.id) || !validId(p.device) || !validId(p.branch) || !p.cashier?.id || !p.cashier?.name || !Number.isFinite(Date.parse(p.createdAt)) || !Array.isArray(p.items) || !p.items.length || p.items.length>200) throw Error('Venta inválida');
  if(p.stockOwner!==undefined&&(typeof p.stockOwner!=='string'||p.stockOwner!==p.cashier.id))throw Error('El inventario no corresponde al cajero');
  let sum=0; const seen=new Set();
  for (const i of p.items) { if (!i.productId || seen.has(i.productId) || !Number.isSafeInteger(i.quantity) || i.quantity<1 || i.quantity>10000) throw Error('Cantidad inválida'); seen.add(i.productId); money(i.price); sum+=i.quantity*i.price; }
  money(sum); money(p.discount); money(p.total); money(p.cash);
  if (p.subtotal!==sum || p.discount>sum || p.total!==sum-p.discount || p.cash<p.total || p.change!==p.cash-p.total) throw Error('Importes incoherentes');
}
export function saveSale(db,device,user,input,key) {
  return transaction(db,()=>{
    if(hierarchyEnabled(db)&&user.role!=='cajero')throw Error('Inicia sesión como cajero para vender');
    const register=db.prepare('SELECT * FROM registers WHERE id=?').get(device);if(!register)throw Error('Caja no provisionada');
    let requestSignature;
    if(input.requestId!==undefined) {
      if(!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.requestId))throw Error('Identificador de cobro inválido');
      const request={device,actor:user.id,items:input.items,cash:input.cash,discount:input.discount??0,customer:input.customer??null};if(input.receipt!==undefined)request.receipt=normalizeReceipt(input.receipt);requestSignature=sign(request,key);
      const previous=db.prepare('SELECT * FROM checkout_requests WHERE id=?').get(input.requestId);
      if(previous){if(previous.device!==device||previous.actor!==user.id||previous.request_signature!==requestSignature)throw Error('El intento de cobro ya existe con contenido diferente');const sale=db.prepare('SELECT * FROM sales WHERE id=?').get(previous.sale_id);assertSaleIntegrity(db,sale,key);return JSON.parse(sale.payload);}
    }
    if (!Array.isArray(input.items) || input.items.length===0 || input.items.length>200) throw Error('Carrito vacío o demasiado grande');
    const items=input.items.map(i=>{
      const product=cashierCatalog(db,device,user).find(p=>p.id===i.productId);
      if (!product || !product.active || !Number.isSafeInteger(i.quantity) || i.quantity<1 || i.quantity>product.stock) throw Error('Producto inactivo, cantidad inválida o stock insuficiente');
      return {productId:product.id,name:product.name,price:product.price,quantity:i.quantity};
    });
    const subtotal=items.reduce((s,i)=>s+i.price*i.quantity,0), discount=money(input.discount??0);
    if (discount && user.role!=='administrador') throw Error('Solo el administrador autoriza descuentos');
    const p={id:randomUUID(),device,branch:register.branch_id,cashier:{id:user.id,name:user.name},createdAt:new Date().toISOString(),items,subtotal,discount,total:subtotal-discount,cash:input.cash,change:input.cash-(subtotal-discount)};
    if(hierarchyEnabled(db)){p.cashier.id=canonicalId(db,user.id);p.stockOwner=p.cashier.id;}
    if(input.customer!==undefined) p.customer=input.customer;
    if(input.receipt!==undefined){p.receipt=normalizeReceipt(input.receipt);if(p.receipt.name)p.customer=p.receipt.name;else delete p.customer;}
    validateSale(p); const signature=sign(p,key);
    insertSale(db,p,signature,'pendiente');
    if(input.requestId)db.prepare('INSERT INTO checkout_requests VALUES (?,?,?,?,?)').run(input.requestId,device,user.id,requestSignature,p.id);
    db.prepare('INSERT INTO outbox(sale_id) VALUES (?)').run(p.id);
    audit(db,user.username,'venta_confirmada',{id:p.id,total:p.total}); return p;
  });
}
export function insertSale(db,p,signature,status) {
  db.prepare('INSERT INTO sales VALUES (?,?,?,?,?,?)').run(p.id,p.device,p.createdAt,JSON.stringify(p),signature,status);
  for (const i of p.items) {
    const result=p.stockOwner?db.prepare('UPDATE cashier_stocks SET quantity=quantity-? WHERE device=? AND owner=? AND product_id=? AND quantity>=?').run(i.quantity,p.device,p.stockOwner,i.productId,i.quantity):db.prepare('UPDATE stocks SET quantity=quantity-? WHERE device=? AND product_id=? AND quantity>=?').run(i.quantity,p.device,i.productId,i.quantity);
    if (result.changes!==1) throw Error('Conflicto de inventario: stock central/local insuficiente o producto desconocido');
    db.prepare('INSERT INTO sale_items VALUES (?,?,?,?)').run(p.id,i.productId,i.quantity,i.price);
    db.prepare('INSERT INTO movements VALUES (?,?,?,?,?,?,?)').run(randomUUID(),p.id,p.device,i.productId,-i.quantity,'venta',p.createdAt);
  }
  db.prepare('INSERT INTO payments VALUES (?,?,?)').run(p.id,p.cash,p.change);
}
export function receiveSale(db,body,key) {
  if (!verify(body.payload,body.signature,key)) throw Error('Firma de integridad inválida');
  validateSale(body.payload); const p=body.payload;
  const register=db.prepare('SELECT branch_id FROM registers WHERE id=?').get(p.device);if(!register||register.branch_id!==p.branch)throw Error('Sucursal/caja no autorizada');
  return transaction(db,()=>{
    const previous=db.prepare('SELECT signature FROM sales WHERE id=?').get(p.id);
    if (previous) { if(previous.signature!==body.signature) throw Error('UUID existente con contenido diferente');assertSaleIntegrity(db,db.prepare('SELECT * FROM sales WHERE id=?').get(p.id),key); return {id:p.id,accepted:true,duplicate:true}; }
    insertSale(db,p,body.signature,'sincronizada'); audit(db,p.device,'venta_recibida',{id:p.id});
    return {id:p.id,accepted:true,duplicate:false};
  });
}
export function assertSaleIntegrity(db,row,key) {
  const p=JSON.parse(row.payload);validateSale(p);
  const signingKey=typeof key==='function'?key(p.device):key;
  if(key&&(!signingKey||!verify(p,row.signature,signingKey)))throw Error('Firma local de venta inválida');
  const payment=db.prepare('SELECT * FROM payments WHERE sale_id=?').get(p.id);
  const items=db.prepare('SELECT * FROM sale_items WHERE sale_id=?').all(p.id);
  const movements=db.prepare('SELECT * FROM movements WHERE sale_id=?').all(p.id);
  if(row.id!==p.id||row.device!==p.device||!payment||payment.amount!==p.cash||payment.change_amount!==p.change||items.length!==p.items.length||movements.length!==p.items.length)throw Error('Inconsistencia de venta, pago o movimientos');
  for(const i of p.items){const detail=items.find(d=>d.product_id===i.productId),movement=movements.find(m=>m.product_id===i.productId);if(!detail||detail.quantity!==i.quantity||detail.price!==i.price||!movement||movement.delta!==-i.quantity||movement.device!==p.device)throw Error('Detalle o movimiento alterado');}
  return p;
}
export function sales(db,key) { return db.prepare('SELECT * FROM sales ORDER BY created_at DESC').all().map(r=>({...assertSaleIntegrity(db,r,key),status:r.status,signature:r.signature})); }
