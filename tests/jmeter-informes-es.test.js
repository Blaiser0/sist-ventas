import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {generarInformes} from '../scripts/jmeter/informes-es.mjs';
function fixture(){return mkdtempSync(join(tmpdir(),'nexo-reportes-es-'));}
function put(root,run,scenario,type,changes={}){const dir=join(root,run,scenario);mkdirSync(dir,{recursive:true});const value={tipo:type,aprobado:true,busqueda:{cantidad:100,p95Ms:40},cobro:{cantidad:30,maximoMs:94},erroresTotales:0,ventanaMedicionesMs:28810000,verificacion:{localSales:30,centralSales:30,pending:0,missing:0,localDuplicates:0,stockCorrect:true},...changes};writeFileSync(join(dir,'verificacion.resumen.json'),JSON.stringify(value));writeFileSync(join(dir,'muestras.jtl'),'ORIGINAL SIN MODIFICAR');return dir;}
test('Informes en español: resume mediciones, conserva archivos originales y no aprueba escenarios ausentes',()=>{
 const root=fixture(),dir=put(root,'prueba-2-20261103-134408-9666','cobros-conectados','sale'),source=readFileSync(join(dir,'verificacion.resumen.json'),'utf8');
 generarInformes(root);const partial=readFileSync(join(root,'prueba-2-20261103-134408-9666','informe-es.html'),'utf8');assert.match(partial,/Sin resultado final completo/);assert.match(partial,/94 ms/);assert.match(partial,/Con conexión/);assert.doesNotMatch(partial,/APDEX|Statistics|Throughput/);
 put(root,'prueba-2-20261103-134408-9666','cobros-offline','sale',{verificacion:{online:false,localSales:30,centralSales:0,pending:30,missing:30,localDuplicates:0,stockCorrect:true}});generarInformes(root);
 const index=readFileSync(join(root,'inicio-es.html'),'utf8');assert.match(index,/Cobro con y sin conexión/);assert.match(index,/Sin resultado final/);
 const complete=readFileSync(join(root,'prueba-2-20261103-134408-9666','informe-es.html'),'utf8');assert.doesNotMatch(complete,/Sin resultado final completo/);assert.match(complete,/Las ventas quedan pendientes/);
 assert.equal(readFileSync(join(dir,'verificacion.resumen.json'),'utf8'),source);assert.equal(readFileSync(join(dir,'muestras.jtl'),'utf8'),'ORIGINAL SIN MODIFICAR');
});
test('Conserva fallos, muestra recuperación en segundos y deja ocho horas sin resultado cuando está incompleta',()=>{
 const root=fixture();put(root,'prueba-4-20261103-150000-1','recuperacion','recovery',{aprobado:false,verificacion:{localSales:100,centralSales:99,pending:1,missing:1,localDuplicates:0,elapsedMs:4916.24,stockCorrect:true}});
 mkdirSync(join(root,'prueba-5-20261103-160000-2','resistencia-8h'),{recursive:true});generarInformes(root);
 const recovery=readFileSync(join(root,'prueba-4-20261103-150000-1','informe-es.html'),'utf8');assert.match(recovery,/No cumple/);assert.match(recovery,/4\.92 segundos/);assert.match(recovery,/99 de 100/);
 const endurance=readFileSync(join(root,'prueba-5-20261103-160000-2','informe-es.html'),'utf8');assert.match(endurance,/Sin resultado final completo/);assert.doesNotMatch(endurance,/class="status ok"/);
});
