import {readdirSync,existsSync,copyFileSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {generarInformes} from './informes-es.mjs';

const root=resolve(process.argv[2]||'resultados-jmeter');
const here=dirname(fileURLToPath(import.meta.url));
const analyzer=existsSync(join(here,'jmeter-results.mjs'))?join(here,'jmeter-results.mjs'):resolve(here,'../jmeter-results.js');
let count=0;
for(const entry of readdirSync(root,{withFileTypes:true})){
 if(!entry.isDirectory()||!/^prueba-4-\d{8}-\d{6}-\d+$/.test(entry.name))continue;
 const dir=join(root,entry.name,'recuperacion'),jtl=join(dir,'muestras.jtl'),verify=join(dir,'verificacion.json'),summary=join(dir,'verificacion.resumen.json');
 // Solo resultados finalizados: no intervenir en ensayos todavía activos.
 if(!existsSync(jtl)||!existsSync(verify)||!existsSync(summary))continue;
 if(!existsSync(summary+'.antes-correccion'))copyFileSync(summary,summary+'.antes-correccion');
 const child=spawnSync(process.execPath,[analyzer,jtl,verify,'recovery','0','100'],{encoding:'utf8'});
 if(child.error||![0,1].includes(child.status))throw Error(child.error?.message||child.stderr||'No se pudo recalcular el resultado');
 console.log(`${entry.name}: ${child.status===0?'Cumple':'No cumple; revisar las comprobaciones originales'}`);count++;
}
console.log(`Informes de recuperación recalculados: ${count}. Mediciones JTL y verificaciones originales conservadas.`);
console.log(JSON.stringify(generarInformes(root),null,2));
