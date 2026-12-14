import test from 'node:test';
import assert from 'node:assert/strict';
import {checkCase,evaluateGate,allIds} from '../gate.mjs';
import {evaluate,salesIntegrity} from '../performance/evaluate.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
test('Gate rechaza reportes ausentes, inválidos y jobs cancelados',()=>{
 assert.equal(evaluateGate([]).passed,false);assert.equal(evaluateGate([{id:'FIA-01',status:'passed'}]).passed,false);assert.equal(evaluateGate([],{jobs:{security:'cancelled'}}).passed,false);
 assert.equal(checkCase({id:'SEG-05',status:'passed',commit:'x',date:new Date().toISOString(),exitCode:0,vulnerabilities:{high:1,critical:0}}),false);
});
test('Gate exige autenticación ZAP y controles de acceso, no solo status passed',()=>{
 const base={status:'passed',commit:'x',date:new Date().toISOString()};assert.equal(checkCase({...base,id:'SEG-01',authenticatedActiveResponses:0,highUnresolved:0,confirmedHigh:0}),false);
 assert.equal(checkCase({...base,id:'SEG-03',withoutSession:401,invalidSession:200}),false);
 assert.equal(checkCase({...base,id:'SEG-03',withoutSession:401,invalidSession:401}),true);
});
test('Gate rechaza recuperación tardía, pérdidas y duplicados',()=>{
 const r={id:'FIA-03',status:'passed',commit:'x',date:new Date().toISOString(),ids:Array.from({length:20},(_,i)=>String(i)),recoveryMs:500,local:{pending:0},central:{}};r.local.ids=[...r.ids];r.central.ids=[...r.ids];assert.equal(checkCase(r),true);
 assert.equal(checkCase({...r,recoveryMs:120001}),false);assert.equal(checkCase({...r,central:{ids:r.ids.slice(1)}}),false);assert.equal(checkCase({...r,local:{pending:0,ids:[...r.ids,r.ids[0]]}}),false);
});
test('Evaluador excluye calentamiento, separa operaciones y rechaza ventanas incompletas',()=>{
 const dir=mkdtempSync(join(tmpdir(),'quality-evaluator-')),file=join(dir,'samples.jtl');
 try{const header='timeStamp,elapsed,label,success,threadName,allThreads\n';
  const rows=['0,9999,WARM_ESTADO,false,warm,10','1000,10,ESTADO,true,a,10','121000,20,ESTADO,true,a,10','1000,10,PRODUCTO,true,a,10','121000,20,PRODUCTO,true,a,10'];
  writeFileSync(file,header+rows.join('\n'));assert.equal(evaluate(file,{duration:120,users:10}).passed,true);
  writeFileSync(file,header+rows.join('\n').replaceAll('121000','2000'));assert.equal(evaluate(file,{duration:120,users:10}).passed,false);
  writeFileSync(file,header+rows.join('\n').replaceAll('121000','109000'));assert.equal(evaluate(file,{duration:120,users:10}).passed,false);
  writeFileSync(file,header+rows.join('\n').replace('121000,20,PRODUCTO,true','121000,3000,PRODUCTO,true'));assert.equal(evaluate(file,{duration:120,users:10}).passed,false);
  writeFileSync(file,header);assert.equal(evaluate(file,{duration:120,users:10}).passed,false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
test('Gate completo acepta16 reportes válidos y rechaza omisión, duplicado o job ausente',()=>{
 const base={status:'passed',commit:'synthetic-unit-fixture',date:new Date().toISOString()};
 const records=allIds.map(id=>{
  const r={...base,id};
  if(id.startsWith('FIA')){const n=id==='FIA-04'?1:20;r.ids=Array.from({length:n},(_,i)=>String(i));r.local={ids:[...r.ids],pending:['FIA-01','FIA-02'].includes(id)?20:0,requests:[{}]};r.central={ids:[...r.ids]};r.recoveryMs=100;r.interrupted=true;}
  if(id.startsWith('REN')){const duration=id==='REN-04'?1800:id==='REN-02'?60:id==='REN-03'?90:120;r.results=(id==='REN-02'?[10,20,40]:[id==='REN-05'?5:10]).map(users=>({users,durationSeconds:duration,warmupSeconds:20,loginErrors:0,operations:Object.fromEntries((id==='REN-05'?['VENTA']:['ESTADO','PRODUCTO']).map(label=>[label,{samples:100,spanSeconds:duration,p95Ms:50,errorPercent:0}]))}));r.spike=Object.fromEntries(['base','subida','pico','recuperacion'].map(k=>[k,{samples:10}]));r.resources={samples:1800,peakRssBytes:100000,peakCpuPercent:10};}
  if(id==='REN-05')r.salesIntegrity={passed:true,missingConfirmedSales:0};
  if(id==='SEG-01')Object.assign(r,{authenticatedActiveResponses:20,highUnresolved:0,confirmedHigh:0,protectedEndpoints:[{},{}]});
  if(id==='SEG-02')Object.assign(r,{sqlLoginStatus:401,sqlLookupStatus:404,browser:{executed:false,injectedNodes:0,payloadShownAsText:true}});
  if(id==='SEG-03')Object.assign(r,{withoutSession:401,invalidSession:401});
  if(id==='SEG-04')Object.assign(r,{productsStatus:400,usersStatus:400,dataUnchanged:true});
  if(id==='SEG-05')Object.assign(r,{exitCode:0,vulnerabilities:{high:0,critical:0}});
  if(id==='SEG-06')r.oldCookieStatus=401;return r;
 });
 assert.equal(evaluateGate(records,{full:true}).passed,true);
 assert.equal(evaluateGate(records.slice(1),{full:true}).passed,false);
 assert.equal(evaluateGate([...records,records[0]],{full:true}).passed,false);
 assert.equal(evaluateGate(records,{full:true,jobs:{reliability:'success',performance:'success'}}).passed,false);
 const noDiagnostics=records.filter(r=>!['REN-02','REN-03','REN-04'].includes(r.id));assert.equal(evaluateGate(noDiagnostics).passed,true);assert.equal(evaluateGate(noDiagnostics,{full:true}).passed,false);
});
test('REN-05 exige UUID reales únicos en respuestas y rechaza duplicados',()=>{
 const r={label:'VENTA',success:'true',responseMessage:'SALE_UUID:12345678-1234-4123-8123-123456789012'};
 assert.equal(salesIntegrity([r]).passed,true);assert.equal(salesIntegrity([r,r]).passed,false);assert.equal(salesIntegrity([{...r,responseMessage:'Created'}]).passed,false);
});
