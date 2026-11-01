import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync as PlainSQLite} from 'node:sqlite';
import Database from 'better-sqlite3-multiple-ciphers';
import {randomBytes} from 'node:crypto';
import {request} from 'node:https';
import {Agent,fetch} from 'undici';
import {openDb} from '../src/db.js';
import {saveSale,sales} from '../src/domain.js';
import {migrateEncryption} from '../src/migrate-encryption.js';
import {centralServer} from '../src/central.js';
import {SyncEngine} from '../src/sync.js';
import {setupTls} from '../scripts/secure-setup.js';
const root=mkdtempSync(join(tmpdir(),'nexo-secure-')),evidence={date:new Date().toISOString(),tests:[]};
function check(name,fn){test(name,async()=>{try{await fn();evidence.tests.push({name,status:'Aprobado'});}catch(e){evidence.tests.push({name,status:'Fallido',error:e.message});throw e;}finally{writeFileSync('docs/evidencia-cifrado-tls.json',JSON.stringify(evidence,null,2));}});}
check('Base persistente cifrada: SQLite normal, clave ausente y clave errónea rechazados',()=>{
 const path=join(root,'encrypted.sqlite'),key=randomBytes(32);let db=openDb(path,{encryptionKey:key});const user=db.prepare("SELECT * FROM users WHERE username='admin'").get(),sale=saveSale(db,'caja-01',user,{items:[{productId:'775000001',quantity:1}],cash:1000},'signature-key');db.close();
 const raw=readFileSync(path);assert.notEqual(raw.subarray(0,16).toString(),'SQLite format 3\0');assert.equal(raw.includes(Buffer.from(sale.id)),false);
 const plain=new PlainSQLite(path);try{assert.throws(()=>plain.prepare('SELECT * FROM sales').all());}finally{plain.close();}
 const noKey=new Database(path);try{assert.throws(()=>noKey.prepare('SELECT * FROM sales').all());}finally{noKey.close();}
 assert.throws(()=>openDb(path,{encryptionKey:randomBytes(32)}));db=openDb(path,{encryptionKey:key});assert.equal(sales(db,'signature-key')[0].id,sale.id);db.close();evidence.encryption={engine:'SQLite3MultipleCiphers',cipher:'chacha20',plainHeader:false,wrongKeyRejected:true,noKeyRejected:true,reopenedSalePreserved:true};
});
check('Migración de SQLite en claro: filas conservadas y respaldo cifrado',()=>{
 const path=join(root,'legacy.sqlite'),key=randomBytes(32),plain=new PlainSQLite(path);plain.exec('CREATE TABLE sample(id TEXT PRIMARY KEY,value INTEGER); INSERT INTO sample VALUES (\'venta-anterior\',12345)');plain.close();
 const result=migrateEncryption(path,{key});assert.ok(result.backup);assert.equal(readFileSync(result.backup).includes(Buffer.from('venta-anterior')),false);const encrypted=new Database(path);try{encrypted.pragma("cipher='chacha20'");encrypted.key(key);assert.equal(encrypted.prepare('SELECT value FROM sample').get().value,12345);}finally{encrypted.close();}evidence.migration={preserved:true,encryptedBackup:true};
});
check('Sincronización HTTPS real con CA validada y rechazo de CA/hostname incorrectos',async()=>{
 const dir=join(root,'tls');setupTls(dir);const ca=readFileSync(join(dir,'ca.crt')),db=openDb(join(root,'tls-local.sqlite'));
 const central=centralServer({path:join(root,'tls-central.sqlite'),port:0,key:'tls-signature-key',tls:{key:readFileSync(join(dir,'central.key')),cert:readFileSync(join(dir,'central.crt'))}});
 await new Promise(r=>central.server.listening?r():central.server.once('listening',r));const url=`https://127.0.0.1:${central.server.address().port}`,engine=new SyncEngine(db,url,'tls-signature-key',{caPath:join(dir,'ca.crt')}),untrusted=new SyncEngine(db,url,'tls-signature-key',{caPath:join(root,'missing-ca.crt')});
 let mismatch;
 try{
  const user=db.prepare("SELECT * FROM users WHERE username='admin'").get();for(let i=0;i<5;i++)saveSale(db,'caja-01',user,{items:[{productId:'775000001',quantity:1}],cash:1000},'tls-signature-key');
  await untrusted.tick(true);assert.equal(untrusted.state.connected,false);assert.equal(sales(central.db,'tls-signature-key').length,0);
  await engine.tick(true);assert.equal(engine.state.connected,true,JSON.stringify(engine.state));assert.equal(sales(central.db,'tls-signature-key').length,5);assert.equal(db.prepare('SELECT count(*) n FROM outbox').get().n,0);await engine.tick(true);assert.equal(sales(central.db,'tls-signature-key').length,5);
  mismatch=new Agent({connect:{ca,servername:'nombre-incorrecto.invalid',rejectUnauthorized:true}});await assert.rejects(fetch(url+'/health',{dispatcher:mismatch,signal:AbortSignal.timeout(3000)}));
  const protocol=await new Promise((resolve,reject)=>{const req=request(url+'/health',{ca,minVersion:'TLSv1.2',rejectUnauthorized:true},res=>{const protocol=res.socket.getProtocol();res.resume();res.on('end',()=>resolve(protocol));});req.on('error',reject);req.end();});assert.ok(['TLSv1.2','TLSv1.3'].includes(protocol));
  await assert.rejects(fetch(url.replace('https:','http:')+'/health',{signal:AbortSignal.timeout(3000)}));evidence.tls={protocol,certificateValidated:true,untrustedCaRejected:true,wrongHostnameRejected:true,httpRejected:true,sales:5,unique:5};
 }finally{await engine.agent?.close();await untrusted.agent?.close();await mismatch?.close();await new Promise(r=>central.server.close(r));central.db.close();db.close();}
});

