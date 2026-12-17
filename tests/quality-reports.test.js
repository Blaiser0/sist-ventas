import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {readReports} from '../quality/gate.mjs';
const root=()=>mkdtempSync(join(tmpdir(),'nexo-quality-report-'));
function put(dir,file,data){const path=join(dir,file);mkdirSync(resolve(path,'..'),{recursive:true});writeFileSync(path,typeof data==='string'?data:JSON.stringify(data));return path;}
function cli(cwd,script,args=[]){const result=spawnSync(process.execPath,[resolve(script),...args],{cwd,encoding:'utf8',windowsHide:true,timeout:20000});assert.equal(result.signal,null,result.stderr);return result;}
const fia=()=>{const ids=Array.from({length:20},(_,i)=>String(i));return {id:'FIA-01',status:'passed',commit:'synthetic-commit',date:new Date().toISOString(),ids,local:{ids,pending:20}};};
test('Generadores JMX: conservan autenticación, ventas con UUID y criterios de carga y calentamiento',()=>{
 const dir=root();assert.equal(cli(dir,'scripts/build-jmeter-plan.cjs').status,0);
 const old=readFileSync(join(dir,'tests/jmeter/nexo.jmx'),'utf8');assert.match(old,/props.get\('credentials'\)/);assert.match(old,/\$\{password\}/);assert.match(old,/\$\{__UUID\(\)\}/);assert.match(old,/stockOwner/);
 assert.equal(cli(dir,'quality/performance/build.mjs').status,0);
 for(const id of ['REN-01','REN-02','REN-03','REN-04','REN-05']){const xml=readFileSync(join(dir,'quality/performance',id+'.jmx'),'utf8');assert.match(xml,/Calentamiento excluido/);assert.match(xml,/stopthread/);assert.match(xml,/\$\{__P\(accounts\)\}/);assert.match(xml,/Contrato HTTP/);if(id==='REN-05')assert.match(xml,/SALE_UUID_INVALID/);if(id==='REN-03'){assert.match(xml,/BASE_5/);assert.match(xml,/PICO_25/);}else assert.match(xml,/\$\{__P\(duration,120\)\}/);}
});
test('Lector de evidencias: calcula recursos y detecta ventas confirmadas ausentes o duplicadas',()=>{
 const dir=root(),id1='11111111-1111-4111-8111-111111111111',id2='22222222-2222-4222-8222-222222222222';
 put(dir,'nested/FIA-01.json',fia());put(dir,'ignored.json',{id:'SEG-01'});put(dir,'SEG-03.json','{broken');
 put(dir,'REN-04.json',{id:'REN-04'});put(dir,'REN-04/resources.json',[{rssBytes:100,cpuPercent:2},{rssBytes:200,cpuPercent:8}]);
 put(dir,'REN-05.json',{id:'REN-05'});put(dir,'REN-05/users-5/samples.jtl',`label,success,responseMessage\nWARM_VENTA,true,SALE_UUID:${id1}\nVENTA,true,SALE_UUID:${id2}\n`);put(dir,'REN-05/persistence.json',{localIds:[id1,id2]});
 let records=readReports(dir);assert.equal(records.length,4);assert.equal(records.find(r=>r.id==='SEG-03').status,'invalid');assert.deepEqual(records.find(r=>r.id==='REN-04').resources,{samples:2,peakRssBytes:200,peakCpuPercent:8});assert.equal(records.find(r=>r.id==='REN-05').salesIntegrity.passed,true);
 put(dir,'REN-05/persistence.json',{localIds:[id1,id1]});records=readReports(dir);const sale=records.find(r=>r.id==='REN-05');assert.equal(sale.salesIntegrity.passed,false);assert.equal(sale.salesIntegrity.localDuplicates,1);assert.equal(sale.salesIntegrity.missingConfirmedSales,1);
 put(dir,'REN-04/resources.json',[{rssBytes:'invalid',cpuPercent:8}]);put(dir,'REN-05/persistence.json',{});records=readReports(dir);assert.equal(records.find(r=>r.id==='REN-04').status,'invalid');assert.equal(records.find(r=>r.id==='REN-05').status,'invalid');
});
test('Gate CLI: rechaza una carpeta incompleta y publica el motivo sin inventar aprobaciones',()=>{
 const dir=root(),reports=join(dir,'reports');put(reports,'FIA-01.json',fia());
 const result=cli(dir,'quality/gate.mjs',[reports]);assert.equal(result.status,1,result.stderr);
 const gate=JSON.parse(readFileSync(join(reports,'gate.json'),'utf8'));assert.equal(gate.passed,false);assert.ok(gate.errors.some(e=>e.startsWith('FIA-02:')));assert.equal(gate.caseResults.length,1);assert.equal(gate.caseResults[0].valid,true);
});
test('Resumen CLI: diferencia evidencia local de remota y conserva escenarios pendientes',()=>{
 for(const remote of [false,true]){
  const dir=root(),reports=join(dir,'reports'),data=fia();if(remote)data.runUrl='https://github.com/fixture/project/actions/runs/fixture';
  put(reports,'FIA-01.json',data);mkdirSync(join(dir,'src'));mkdirSync(join(dir,'public'));put(dir,'package.json',{});put(dir,'package-lock.json',{});
  const result=cli(dir,'quality/summary.mjs',[reports]);assert.equal(result.status,0,result.stderr);
  const summary=JSON.parse(readFileSync(join(reports,'summary.json'),'utf8'));assert.equal(summary.planned,16);assert.equal(summary.executed,1);assert.equal(summary.passed,1);assert.equal(summary.rows.filter(r=>r.status==='Pendiente').length,15);
  const html=readFileSync(join(reports,'summary.html'),'utf8');assert.match(html,remote?/GitHub Actions/:/Entorno local/);assert.match(html,/1\/16/);
 }
});
test('Comparador CLI: presenta una regresión y mantiene el gate completo rechazado cuando faltan casos',()=>{
 const dir=root(),before=join(dir,'before'),after=join(dir,'after');put(before,'FIA-01.json',fia());put(after,'FIA-01.json',{...fia(),status:'failed'});
 const result=cli(dir,'quality/compare.mjs',[before,after]);assert.equal(result.status,0,result.stderr);
 const md=readFileSync(join(dir,'quality/reports/comparison.md'),'utf8');assert.match(md,/FIA-01 \| Aprobado \| Falló/);assert.match(readFileSync(join(dir,'quality/reports/summary.md'),'utf8'),/RECHAZADO/);
});
test('Reparador de informes: recalcula ensayos finalizados, conserva el respaldo y omite los incompletos',()=>{
 const dir=root(),run='prueba-4-20261217-120000-1234',base=join(dir,run,'recuperacion');
 const rows=Array.from({length:100},(_,i)=>`${i*100},17,COBRAR,true`);const csv='timeStamp,elapsed,label,success\n'+rows.join('\n')+'\n';
 put(base,'muestras.jtl',csv);put(base,'verificacion.json',{online:true,localSales:100,centralSales:100,pending:0,missing:0,unexpected:0,localDuplicates:0,stockCorrect:true,passed:true,elapsedMs:4916.24});put(base,'verificacion.resumen.json',{tipo:'recovery',aprobado:false});
 mkdirSync(join(dir,'prueba-4-20261217-120001-1234','recuperacion'),{recursive:true});
 const result=cli(dir,'scripts/jmeter/reparar-informes.mjs',[dir]);assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/recalculados: 1/);assert.equal(JSON.parse(readFileSync(join(base,'verificacion.resumen.json'),'utf8')).aprobado,true);assert.equal(JSON.parse(readFileSync(join(base,'verificacion.resumen.json.antes-correccion'),'utf8')).aprobado,false);assert.equal(readFileSync(join(base,'muestras.jtl'),'utf8'),csv);assert.ok(existsSync(join(dir,'inicio-es.html')));
});
