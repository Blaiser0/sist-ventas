import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createLab,until} from '../lib/lab.mjs';
import {record} from '../lib/report.mjs';

for(const id of ['FIA-01','FIA-02','FIA-03','FIA-04','FIA-05'])test(id,{timeout:180000},()=>record(id,async()=>{
 const lab=await createLab();try{
  await lab.stopCentral();let cookie=await lab.login();const ids=[];
  if(id==='FIA-04'){const request=randomUUID();ids.push(await lab.sell(cookie,request));assert.equal(await lab.sell(cookie,request),ids[0]);assert.equal(lab.local().ids.length,1);return {expected:1,local:lab.local(),ids};}
  for(let i=0;i<20;i++)ids.push(await lab.sell(cookie));assert.equal(new Set(ids).size,20);assert.deepEqual(lab.local().ids,[...ids].sort());assert.equal(lab.local().pending,20);assert.equal(lab.remote().ids.length,0);
  if(id==='FIA-02'){await lab.stopBox();await lab.startBox();cookie=await lab.login();assert.deepEqual(lab.local().ids,[...ids].sort());assert.equal(lab.local().pending,20);}
  let recoveryMs=null,interrupted=false;
  if(['FIA-03','FIA-05'].includes(id)){
   const start=performance.now();await lab.startCentral();
   if(id==='FIA-05'){
    // Perder el ACK después del commit fuerza un reenvío auténtico del mismo UUID.
    lab.central.server.prependListener('request',(req,res)=>{if(req.url!=='/sales'||interrupted)return;const end=res.end;res.end=function(...args){if(interrupted)return end.apply(this,args);interrupted=true;res.destroy();setImmediate(()=>lab.stopCentral().catch(()=>{}));return this;};});
    await until(()=>interrupted,30000);await until(()=>!lab.central,10000);await new Promise(r=>setTimeout(r,200));await lab.startCentral();
   }
   await until(()=>lab.local().pending===0&&lab.remote().ids.length===20,120000);recoveryMs=performance.now()-start;
   assert.ok(recoveryMs<=120000);assert.deepEqual(lab.remote().ids,[...ids].sort());assert.equal(new Set(lab.remote().ids).size,20);if(id==='FIA-05')assert.equal(interrupted,true);
  }
  return {ids,local:lab.local(),central:lab.remote(),recoveryMs,interrupted,losses:ids.filter(x=>!lab.local().ids.includes(x)).length,duplicates:lab.local().ids.length-new Set(lab.local().ids).size};
 }finally{await lab.close();}
}));
