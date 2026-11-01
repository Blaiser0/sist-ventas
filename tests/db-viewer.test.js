import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,copyFileSync,mkdirSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openDb} from '../src/db.js';
import {saveSale} from '../src/domain.js';
import {inspectDatabase} from '../scripts/view-db.js';
test('Visor cifrado: consulta sin modificar ni exponer contraseñas o credenciales',()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-view-')),path=join(root,'box.sqlite'),db=openDb(path),user=db.prepare("SELECT * FROM users WHERE username='admin'").get();
 saveSale(db,'caja-01',user,{items:[{productId:'775000001',quantity:1}],cash:1000},'viewer-test');db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run('caja-01','secreto-que-no-debe-mostrarse');db.close();const before=readFileSync(path);
 assert.equal(inspectDatabase(path).tables.find(t=>t.tabla==='sales').registros,1);const sale=inspectDatabase(path,{table:'sales',schema:true});assert.equal(sale.rows[0].total_soles,'4.80');
 assert.equal(JSON.stringify(inspectDatabase(path,{table:'users'})).includes(user.password),false);assert.equal(JSON.stringify(inspectDatabase(path,{table:'device_credentials'})).includes('secreto-que-no-debe-mostrarse'),false);assert.throws(()=>inspectDatabase(path,{table:'sales; DROP TABLE sales'}),/desconocida/);assert.ok(before.equals(readFileSync(path)));
 const other=join(root,'without-key');mkdirSync(other);copyFileSync(path,join(other,'copy.sqlite'));assert.throws(()=>inspectDatabase(join(other,'copy.sqlite')),/clave original/);assert.equal(existsSync(join(other,'database-key.dpapi')),false);assert.equal(existsSync(join(other,'database-key.secret')),false);
});
