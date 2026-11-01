import Database from 'better-sqlite3-multiple-ciphers';
import {existsSync,readFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {databaseKey} from '../src/db.js';

// No usa openDb: ese inicializador crea tablas y datos de demostración.
// Este lector exige archivo/clave existentes y abre SQLite en solo lectura.
export function inspectDatabase(path,{table,limit=30,schema=false}={}){
  path=resolve(path);if(!existsSync(path))throw Error('No existe la base indicada');
  const keyFile=join(dirname(path),process.platform==='win32'?'database-key.dpapi':'database-key.secret');
  if(!existsSync(keyFile))throw Error('Falta la clave original junto a esta base. No se generó otra clave.');
  if(!Number.isInteger(limit)||limit<1||limit>1000)throw Error('El límite debe estar entre 1 y 1000');
  const db=new Database(path,{readonly:true,fileMustExist:true});
  try{
    db.pragma("cipher='chacha20'");db.key(databaseKey(dirname(path)));db.pragma('query_only=ON');
    const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map(t=>t.name);
    if(!table)return {path,tables:tables.map(name=>({tabla:name,registros:db.prepare(`SELECT count(*) n FROM "${name}"`).get().n}))};
    if(!tables.includes(table))throw Error('Tabla desconocida. Ejecuta sin --table para ver la lista.');
    const structure=db.prepare(`PRAGMA table_info("${table}")`).all();
    // Proyección explícita: nunca SELECT * de tablas con contraseñas/secretos.
    const columns=structure.map(c=>c.name).filter(name=>!['password','sync_key','request_signature'].includes(name));
    const selected=columns.map(name=>'"'+name.replaceAll('"','""')+'"').join(',');
    const rows=db.prepare(`SELECT ${selected} FROM "${table}" ORDER BY rowid DESC LIMIT ?`).all(limit);
    if(table==='sales')for(const row of rows){const sale=JSON.parse(row.payload);delete row.payload;delete row.signature;Object.assign(row,{sucursal:sale.branch,cajero:sale.cashier.name,total_centimos:sale.total,total_soles:(sale.total/100).toFixed(2),productos:sale.items.map(i=>`${i.quantity} × ${i.name}`).join('; ')});}
    return {path,table,limit,total:db.prepare(`SELECT count(*) n FROM "${table}"`).get().n,...(schema?{schema:structure.map(c=>({columna:c.name,tipo:c.type,obligatoria:!!c.notnull,clavePrimaria:!!c.pk}))}:{}),rows};
  }finally{db.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1];};
  try{const config=arg('--config',null),path=config?JSON.parse(readFileSync(resolve(config),'utf8')).database:arg('--db','data/central.sqlite');const result=inspectDatabase(path,{table:arg('--table',null),limit:Number(arg('--limit','30')),schema:process.argv.includes('--schema')});
    console.log('SOLO LECTURA · '+result.path);
    if(result.tables)console.table(result.tables);else{console.log(`Tabla ${result.table} · ${result.total} registros · máximo ${result.limit} mostrados`);if(result.schema)console.table(result.schema);console.table(result.rows);}
  }catch(e){console.error(e.message);process.exitCode=1;}
}
