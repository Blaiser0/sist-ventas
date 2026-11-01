import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {normalizeReceipt} from '../public/receipt-fields.js';
import {openDb,sign} from '../src/db.js';
import {saveSale,receiveSale,sales} from '../src/domain.js';
const report={date:new Date().toISOString(),tests:[]};
function check(name,fn){test(name,()=>{try{fn();report.tests.push({name,status:'Aprobado'});}catch(e){report.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-comprobantes.json',JSON.stringify(report,null,2));}});}
check('Boleta: nombre/DNI opcionales; factura: nombre o RUC obligatorio y formatos validados',()=>{
 assert.deepEqual(normalizeReceipt({type:'boleta',name:'',document:''}),{type:'boleta',name:'',document:''});
 assert.equal(normalizeReceipt({type:'boleta',name:' Ana ',document:'12345678'}).name,'Ana');
 assert.throws(()=>normalizeReceipt({type:'boleta',name:'',document:'123'}),/8 dígitos/);
 assert.throws(()=>normalizeReceipt({type:'factura',name:'  ',document:''}),/nombre o el RUC/);
 assert.equal(normalizeReceipt({type:'factura',name:'Empresa de ejemplo',document:''}).document,'');
 assert.equal(normalizeReceipt({type:'factura',name:'',document:'20123456789'}).name,'');
 assert.equal(normalizeReceipt({type:'factura',name:'Empresa',document:'20123456789'}).type,'factura');
 assert.throws(()=>normalizeReceipt({type:'factura',name:'Empresa',document:'12345678'}),/11 dígitos/);
 assert.throws(()=>normalizeReceipt({type:'factura',name:'Empresa',document:'20ABC456789'}),/11 dígitos/);
 assert.throws(()=>normalizeReceipt({type:'otro',name:'',document:''}),/inválidos/);
});
check('Comprobante persistido, firmado y sincronizado sin duplicarse; legado conservado',()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-receipts-')),path=join(root,'local.sqlite'),central=openDb(join(root,'central.sqlite'));let db=openDb(path);const user=db.prepare("SELECT * FROM users WHERE username='admin'").get(),base={items:[{productId:'775000001',quantity:1}],cash:1000},key='receipts-test';
 try{
  const old=saveSale(db,'caja-01',user,base,key);assert.equal(old.receipt,undefined);
  const request={...base,requestId:crypto.randomUUID(),receipt:{type:'factura',name:'Empresa de prueba',document:'20123456789'}},invoice=saveSale(db,'caja-01',user,request,key);assert.equal(invoice.customer,'Empresa de prueba');
  assert.equal(saveSale(db,'caja-01',user,request,key).id,invoice.id);assert.throws(()=>saveSale(db,'caja-01',user,{...request,receipt:{type:'boleta',name:'',document:''}},key),/contenido diferente/);
  const body={payload:invoice,signature:sign(invoice,key)};assert.equal(receiveSale(central,body,key).duplicate,false);assert.equal(receiveSale(central,body,key).duplicate,true);assert.equal(sales(central,key).length,1);assert.deepEqual(sales(central,key)[0].receipt,request.receipt);
  assert.throws(()=>receiveSale(central,{payload:{...invoice,receipt:{...invoice.receipt,document:'20987654321'}},signature:body.signature},key),/Firma/);
  db.close();db=openDb(path);assert.deepEqual(sales(db,key).find(s=>s.id===invoice.id).receipt,request.receipt);assert.equal(sales(db,key).find(s=>s.id===old.id).receipt,undefined);
 }finally{db.close();central.close();}
});
check('Factura inválida revierte venta, stock, pago y cola; nombre solo o RUC solo aceptados',()=>{
 const db=openDb(':memory:'),user=db.prepare("SELECT * FROM users WHERE username='admin'").get(),base={items:[{productId:'775000001',quantity:1}],cash:1000};
 try{assert.throws(()=>saveSale(db,'caja-01',user,{...base,receipt:{type:'factura',name:'',document:''}},'key'),/nombre o el RUC/);assert.equal(db.prepare('SELECT count(*) n FROM sales').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM payments').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,0);assert.equal(db.prepare("SELECT quantity FROM stocks WHERE device='caja-01' AND product_id='775000001'").get().quantity,10000);
  const name=saveSale(db,'caja-01',user,{...base,receipt:{type:'factura',name:'Cliente',document:''}},'key'),ruc=saveSale(db,'caja-01',user,{...base,receipt:{type:'factura',name:'',document:'20123456789'}},'key');assert.equal(name.receipt.name,'Cliente');assert.equal(ruc.receipt.document,'20123456789');
 }finally{db.close();}
});
