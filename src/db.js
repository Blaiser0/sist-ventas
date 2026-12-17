import Database from 'better-sqlite3-multiple-ciphers';
import { randomBytes, scryptSync, timingSafeEqual, createHmac, randomUUID } from 'node:crypto';
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { unlinkSync } from 'node:fs';
const windowsSystem=resolve(process.env.SystemRoot||'C:\\Windows','System32');
const powershellBinary=resolve(windowsSystem,'WindowsPowerShell','v1.0','powershell.exe');

function dpapi(value, decrypt=false) {
  const operation=decrypt?'Unprotect':'Protect';
  const code=`Add-Type -AssemblyName System.Security; $bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd()); $result=[Security.Cryptography.ProtectedData]::${operation}($bytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser); [Console]::Out.Write([Convert]::ToBase64String($result))`;
  const result=spawnSync(powershellBinary,['-NoProfile','-NonInteractive','-Command',code],{input:value,encoding:'utf8',windowsHide:true});
  if(result.status!==0) throw Error('No se pudo proteger/abrir la clave mediante Windows DPAPI');
  return result.stdout.trim();
}
const databaseKeys=new Map();
export function deviceSecret(root,id,value){
 if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id))throw Error('Identificador inválido');mkdirSync(root,{recursive:true});
 const path=resolve(root,id+(process.platform==='win32'?'.sync.dpapi':'.sync.secret'));
 if(value!==undefined){if(typeof value!=='string'||value.length<32)throw Error('Credencial de caja inválida');if(existsSync(path))throw Error('La caja ya tiene credencial; no se sobrescribe');writeFileSync(path,process.platform==='win32'?dpapi(Buffer.from(value).toString('base64')):value,{flag:'wx',mode:0o600});restrictFile(path);}
 if(!existsSync(path))throw Error('Falta importar la credencial de esta caja');
 const data=readFileSync(path,'utf8');return process.platform==='win32'?Buffer.from(dpapi(data,true),'base64').toString():data;
}
export function databaseKey(root='data') {
  root=resolve(root);if(databaseKeys.has(root))return databaseKeys.get(root);
  mkdirSync(root,{recursive:true});const path=resolve(root,process.platform==='win32'?'database-key.dpapi':'database-key.secret');
  if(!existsSync(path)){
    const generated=randomBytes(32).toString('base64'),protectedValue=process.platform==='win32'?dpapi(generated):generated;
    try{writeFileSync(path,protectedValue,{flag:'wx',mode:0o600});restrictFile(path);}catch(e){if(e.code!=='EEXIST')throw e;}
  }
  const stored=readFileSync(path,'utf8').trim(),key=Buffer.from(process.platform==='win32'?dpapi(stored,true):stored,'base64');
  if(key.length!==32)throw Error('Clave de cifrado de base inválida');databaseKeys.set(root,key);return key;
}
export function restrictFile(path) {
  if(process.platform!=='win32'||!existsSync(path))return;
  const identity=spawnSync(resolve(windowsSystem,'whoami.exe'),[],{encoding:'utf8',windowsHide:true});
  if(identity.status!==0)throw Error('No se pudo identificar al usuario de Windows');
  const result=spawnSync(resolve(windowsSystem,'icacls.exe'),[resolve(path),'/inheritance:r','/grant:r',`${identity.stdout.trim()}:(F)`,'*S-1-5-18:(F)'],{encoding:'utf8',windowsHide:true});
  if(result.status!==0)throw Error('No se pudieron restringir los permisos del archivo local');
}

export const money = n => { if (!Number.isSafeInteger(n) || n < 0 || n > 100000000) throw Error('Importe inválido'); return n; };
export function passwordHash(password, salt = randomBytes(16).toString('hex')) { return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`; }
export function checkPassword(password, hash) { const [salt] = hash.split(':'); return timingSafeEqual(Buffer.from(passwordHash(password, salt)), Buffer.from(hash)); }
export function secret(root = 'data') {
  mkdirSync(root, { recursive: true }); const path = resolve(root, 'demo-hmac.key');
  if (process.env.POS_HMAC_KEY) {if(process.env.POS_HMAC_KEY.length<32)throw Error('POS_HMAC_KEY requiere al menos 32 caracteres');return process.env.POS_HMAC_KEY;}
  if(process.platform==='win32') {
    const protectedPath=resolve(root,'hmac.dpapi');
    if(!existsSync(protectedPath)) {
      const key=existsSync(path)?readFileSync(path,'utf8').trim():randomBytes(32).toString('hex');
      const encrypted=dpapi(Buffer.from(key).toString('base64'));
      if(Buffer.from(dpapi(encrypted,true),'base64').toString()!==key)throw Error('Verificación DPAPI fallida');
      writeFileSync(protectedPath,encrypted,{flag:'wx'});restrictFile(protectedPath);
      // Se elimina únicamente la copia en claro después de verificar su recuperación.
      if(existsSync(path))unlinkSync(path);
    }
    return Buffer.from(dpapi(readFileSync(protectedPath,'utf8'),true),'base64').toString();
  }
  if (!existsSync(path)) writeFileSync(path, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' });
  return readFileSync(path, 'utf8').trim();
}
export function sign(payload, key) { return createHmac('sha256', key).update(JSON.stringify(payload)).digest('hex'); }
export function verify(payload, signature, key) { const expected = sign(payload, key); return typeof signature === 'string' && signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected)); }
export function transaction(db, fn) { db.exec('BEGIN IMMEDIATE'); try { const result = fn(); db.exec('COMMIT'); return result; } catch(e) { db.exec('ROLLBACK'); throw e; } }
export function openDb(path,{encryptionKey}={}) {
  mkdirSync(dirname(resolve(path)), { recursive: true });
  if(path!==':memory:'&&existsSync(path)&&readFileSync(path).subarray(0,16).equals(Buffer.from('SQLite format 3\0')))throw Error('Base antigua sin cifrado. Detén las cajas y central y ejecuta npm run secure:migrate');
  const db = new Database(path);
  try{if(path!==':memory:'){db.pragma("cipher='chacha20'");db.key(encryptionKey||databaseKey(dirname(resolve(path))));}db.prepare('SELECT count(*) FROM sqlite_master').get();}catch(e){db.close();throw e;}
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS roles(name TEXT PRIMARY KEY);
    INSERT OR IGNORE INTO roles VALUES ('superadmin'),('administrador'),('cajero');
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL REFERENCES roles(name),active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS shared_users(id TEXT PRIMARY KEY,username TEXT UNIQUE NOT NULL,name TEXT NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL REFERENCES roles(name),active INTEGER NOT NULL DEFAULT 1,version INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS shared_user_links(local_id TEXT PRIMARY KEY REFERENCES users(id),central_id TEXT UNIQUE NOT NULL,version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS user_conflicts(username TEXT PRIMARY KEY,central_id TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS deleted_users(user_id TEXT PRIMARY KEY REFERENCES users(id),deleted_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS shared_user_deletions(central_id TEXT PRIMARY KEY REFERENCES shared_users(id),deleted_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS branches(id TEXT PRIMARY KEY,name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS registers(id TEXT PRIMARY KEY,branch_id TEXT NOT NULL REFERENCES branches(id),name TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY,value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS device_credentials(device TEXT PRIMARY KEY REFERENCES registers(id),sync_key TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS inventory_reports(device TEXT PRIMARY KEY REFERENCES registers(id),sequence INTEGER NOT NULL,payload TEXT NOT NULL,signature TEXT NOT NULL,received_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS inventory_cache(owner TEXT PRIMARY KEY,payload TEXT NOT NULL,received_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS categories(name TEXT PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS products(id TEXT PRIMARY KEY,barcode TEXT UNIQUE NOT NULL,name TEXT NOT NULL,category TEXT NOT NULL REFERENCES categories(name),price INTEGER NOT NULL CHECK(price>=0),active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS stocks(device TEXT NOT NULL REFERENCES registers(id),product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity>=0),PRIMARY KEY(device,product_id));
    CREATE TABLE IF NOT EXISTS account_profiles(account_id TEXT PRIMARY KEY,manager_id TEXT);
    CREATE TABLE IF NOT EXISTS cashier_stocks(device TEXT NOT NULL REFERENCES registers(id),owner TEXT NOT NULL,product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity>=0),PRIMARY KEY(device,owner,product_id));
    CREATE TABLE IF NOT EXISTS stock_allocations(id TEXT PRIMARY KEY,device TEXT NOT NULL,owner TEXT NOT NULL,payload TEXT NOT NULL,signature TEXT NOT NULL,status TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS catalog_events(id TEXT PRIMARY KEY,device TEXT NOT NULL REFERENCES registers(id),sequence INTEGER NOT NULL,product_id TEXT NOT NULL REFERENCES products(id),payload TEXT NOT NULL,signature TEXT NOT NULL,status TEXT NOT NULL,priority INTEGER NOT NULL DEFAULT 0,attempts INTEGER NOT NULL DEFAULT 0,next_at INTEGER NOT NULL DEFAULT 0,last_error TEXT,UNIQUE(device,sequence));
    CREATE INDEX IF NOT EXISTS catalog_pending ON catalog_events(device,product_id,status);
    CREATE TABLE IF NOT EXISTS sales(id TEXT PRIMARY KEY,device TEXT NOT NULL REFERENCES registers(id),created_at TEXT NOT NULL,payload TEXT NOT NULL,signature TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pendiente');
    CREATE INDEX IF NOT EXISTS sale_date ON sales(created_at);
    CREATE INDEX IF NOT EXISTS product_name ON products(name);
    CREATE TABLE IF NOT EXISTS sale_items(sale_id TEXT NOT NULL REFERENCES sales(id),product_id TEXT NOT NULL REFERENCES products(id),quantity INTEGER NOT NULL CHECK(quantity>0),price INTEGER NOT NULL CHECK(price>=0),PRIMARY KEY(sale_id,product_id));
    CREATE TABLE IF NOT EXISTS payments(sale_id TEXT PRIMARY KEY REFERENCES sales(id),amount INTEGER NOT NULL,change_amount INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS movements(id TEXT PRIMARY KEY,sale_id TEXT REFERENCES sales(id),device TEXT NOT NULL REFERENCES registers(id),product_id TEXT NOT NULL REFERENCES products(id),delta INTEGER NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS outbox(sale_id TEXT PRIMARY KEY REFERENCES sales(id),attempts INTEGER NOT NULL DEFAULT 0,next_at INTEGER NOT NULL DEFAULT 0,last_error TEXT);
    CREATE TABLE IF NOT EXISTS checkout_requests(id TEXT PRIMARY KEY,device TEXT NOT NULL,actor TEXT NOT NULL,request_signature TEXT NOT NULL,sale_id TEXT NOT NULL UNIQUE REFERENCES sales(id));
    CREATE TABLE IF NOT EXISTS conflicts(id INTEGER PRIMARY KEY,sale_id TEXT NOT NULL,reason TEXT NOT NULL,created_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,created_at TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,detail TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS immutable_sale BEFORE UPDATE OF payload,signature,id,device,created_at ON sales BEGIN SELECT RAISE(ABORT,'Venta inmutable'); END;
    CREATE TRIGGER IF NOT EXISTS immutable_delete BEFORE DELETE ON sales BEGIN SELECT RAISE(ABORT,'Venta inmutable'); END;`);
  for(const table of ['sale_items','payments','audit']) for(const operation of ['UPDATE','DELETE']) db.exec(`CREATE TRIGGER IF NOT EXISTS immutable_${table}_${operation} BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT,'Registro confirmado inmutable'); END;`);
  seed(db);
  if(path!==':memory:')for(const file of [path,path+'-wal',path+'-shm'])restrictFile(file);
  return db;
}
function seed(db) {
  db.prepare('INSERT OR IGNORE INTO branches VALUES (?,?)').run('lima','Lima · San Miguel');
  for (const id of ['caja-01','caja-02']) db.prepare('INSERT OR IGNORE INTO registers VALUES (?,?,?)').run(id,'lima',id);
  if (!db.prepare('SELECT id FROM users LIMIT 1').get()) {
    for (const [username,name,role,pw] of [['admin','Administrador','administrador','Admin2026!'],['cajero','Ana Torres','cajero','Caja2026!']]) db.prepare('INSERT INTO users VALUES (?,?,?,?,?,1)').run(randomUUID(),username,name,passwordHash(pw),role);
  }
  const products = [['775000001','Arroz superior 1 kg','Abarrotes',480],['775000002','Leche entera 1 L','Lácteos',450],['775000003','Aceite vegetal 1 L','Abarrotes',890],['775000004','Azúcar rubia 1 kg','Abarrotes',420],['775000005','Café molido 250 g','Abarrotes',1490],['775000006','Pan integral','Panadería',650],['775000007','Yogur natural 1 L','Lácteos',790],['775000008','Agua mineral 625 ml','Bebidas',200],['775000009','Galletas de avena','Abarrotes',350],['775000010','Detergente 800 g','Limpieza',1290],['775000011','Jugo de naranja 1 L','Bebidas',690],['775000012','Papel higiénico 4 un.','Limpieza',990]];
  for (const [barcode,name,category,price] of products) {
    db.prepare('INSERT OR IGNORE INTO categories VALUES (?)').run(category);
    const id = barcode;
    db.prepare('INSERT OR IGNORE INTO products VALUES (?,?,?,?,?,1)').run(id,barcode,name,category,price);
    for (const device of ['caja-01','caja-02']) db.prepare('INSERT OR IGNORE INTO stocks VALUES (?,?,?)').run(device,id,10000);
  }
}
export function audit(db,actor,action,detail) { db.prepare('INSERT INTO audit(created_at,actor,action,detail) VALUES (?,?,?,?)').run(new Date().toISOString(),actor,action,JSON.stringify(detail)); }
