import {migrateEncryption} from '../src/migrate-encryption.js';
import {writeFileSync} from 'node:fs';
const results=[];for(const name of ['caja-01','caja-02','central']){const result=migrateEncryption(`data/${name}.sqlite`);results.push(result);console.log(result);}
writeFileSync('docs/evidencia-migracion-cifrado.json',JSON.stringify({date:new Date().toISOString(),results},null,2));
