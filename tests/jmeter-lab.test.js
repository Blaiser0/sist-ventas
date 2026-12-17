import {test} from 'node:test';
import assert from 'node:assert/strict';
import {startLab,command} from '../scripts/jmeter-lab.js';

test('Laboratorio JMeter aislado: stock propio, HTTP offline, reintento sin duplicación y recuperación TLS real', {timeout:45000},async()=>{
 const lab=await startLab({boxes:1,online:false,basePort:0,centralPort:0,controlPort:0});
 try{
  assert.match(lab.password,/^[A-Za-z0-9_-]{32}$/);
  const base=lab.urls[0],login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:'cajero01',password:lab.password})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
  const input={requestId:crypto.randomUUID(),items:[{productId:'775000001',quantity:1}],cash:1000};
  const sale=async p=>{const r=await fetch(base+'/api/sales',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(p)});assert.equal(r.status,201);return r.json();};
  const first=await sale(input),repeat=await sale(input);assert.equal(first.id,repeat.id);await sale({...input,requestId:crypto.randomUUID()});
  const offline=lab.status();assert.equal(offline.localSales,2);assert.equal(offline.pending,2);assert.equal(offline.centralSales,0);assert.equal(offline.stockCorrect,true);assert.equal(JSON.stringify(offline).includes(lab.password),false);
  const recovered=await command('recover',lab.dir);assert.equal(recovered.passed,true);assert.equal(recovered.centralSales,2);assert.equal(recovered.pending,0);assert.equal(recovered.localDuplicates,0);
 }finally{await lab.close();}
});
