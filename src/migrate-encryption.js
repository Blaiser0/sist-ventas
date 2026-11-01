import Database from 'better-sqlite3-multiple-ciphers';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {createCipheriv,createDecipheriv,createHmac,randomBytes} from 'node:crypto';
import {databaseKey,restrictFile} from './db.js';
function snapshot(db){const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();return JSON.stringify(tables.map(({name})=>({name,rows:db.prepare(`SELECT * FROM "${name.replaceAll('"','""')}" ORDER BY rowid`).all()})));}
export function migrateEncryption(path,{key=databaseKey(dirname(resolve(path)))}={}){
 if(!existsSync(path))return {path,status:'No existe; se creará cifrada al iniciar'};
 if(!readFileSync(path).subarray(0,16).equals(Buffer.from('SQLite format 3\0'))){const check=new Database(path);try{check.pragma("cipher='chacha20'");check.key(key);check.prepare('SELECT count(*) FROM sqlite_master').get();}finally{check.close();}return {path,status:'Ya cifrada y clave verificada'};}
 const db=new Database(path,{timeout:2000});let backup;
 try{
  db.pragma('wal_checkpoint(TRUNCATE)');if(db.pragma('journal_mode=DELETE',{simple:true})!=='delete')throw Error('No se pudo cerrar WAL; detén todos los procesos');
  db.pragma('locking_mode=EXCLUSIVE');db.exec('BEGIN EXCLUSIVE; COMMIT;');
  const before=snapshot(db);if(db.pragma('integrity_check',{simple:true})!=='ok')throw Error('La base de origen no supera integrity_check');
  const plaintext=readFileSync(path),iv=randomBytes(12),backupKey=createHmac('sha256',key).update('nexo-backup-v1').digest(),cipher=createCipheriv('aes-256-gcm',backupKey,iv),encrypted=Buffer.concat([cipher.update(plaintext),cipher.final()]),tag=cipher.getAuthTag();
  const decipher=createDecipheriv('aes-256-gcm',backupKey,iv);decipher.setAuthTag(tag);if(!Buffer.concat([decipher.update(encrypted),decipher.final()]).equals(plaintext))throw Error('Respaldo cifrado no verificable');
  backup=path+'.pre-encryption.'+Date.now()+'.aesgcm';writeFileSync(backup,Buffer.concat([Buffer.from('NEXOBACKUP1'),iv,tag,encrypted]),{flag:'wx'});restrictFile(backup);
  db.pragma("cipher='chacha20'");db.rekey(key);
  if(db.pragma('integrity_check',{simple:true})!=='ok'||snapshot(db)!==before)throw Error('Verificación de migración fallida: conserva respaldo');
 }finally{db.close();}
 const check=new Database(path);try{check.pragma("cipher='chacha20'");check.key(key);check.prepare('SELECT count(*) FROM sqlite_master').get();}finally{check.close();}
 restrictFile(path);return {path,status:'Migrada; todas las filas conservadas; apertura cifrada verificada',backup,plainHeader:false};
}
