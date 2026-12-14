import test from 'node:test';
import assert from 'node:assert/strict';
import {createLab} from '../lib/lab.mjs';
import {record} from '../lib/report.mjs';
import {checkStoredXss} from './browser.mjs';
for(const id of ['SEG-02','SEG-03','SEG-04','SEG-06'])test(id,{timeout:180000},()=>record(id,async()=>{
 const lab=await createLab({sync:false,users:2});try{
  const before=lab.local();
  if(id==='SEG-03'){const absent=await lab.request('/api/state'),invalid=await lab.request('/api/state',{cookie:'pos_quality-box=invalid'});assert.equal(absent.status,401);assert.equal(invalid.status,401);return {withoutSession:absent.status,invalidSession:invalid.status};}
  if(id==='SEG-06'){const cookie=await lab.login();assert.equal((await lab.request('/api/state',{cookie})).status,200);assert.equal((await lab.request('/api/logout',{cookie,method:'POST',body:{}})).status,200);const replay=await lab.request('/api/state',{cookie});assert.equal(replay.status,401);return {oldCookieStatus:replay.status};}
  if(id==='SEG-04'){const cookie=await lab.login();const products=await lab.request('/api/products',{cookie,method:'POST',body:{id:'forbidden',barcode:'forbidden',name:'Forbidden',category:'QA',price:100,active:1,stock:50}}),users=await lab.request('/api/users',{cookie,method:'POST',body:{username:'forbidden',name:'Forbidden',password:lab.password,role:'administrador'}});assert.ok(products.status>=400&&products.status<500);assert.ok(users.status>=400&&users.status<500);const after=lab.local();assert.deepEqual(after.products,before.products);assert.deepEqual(after.users,before.users);assert.equal(after.mutationDigest,before.mutationDigest);return {productsStatus:products.status,usersStatus:users.status,dataUnchanged:true,beforeDigest:before.mutationDigest,afterDigest:after.mutationDigest};}
  const injection=await lab.request('/api/login',{method:'POST',body:{username:"' OR 1=1 --",password:'invalid'}});assert.equal(injection.status,401);
  const cookie=await lab.login();const lookup=await lab.request('/api/products/lookup?code='+encodeURIComponent("' OR 1=1 --"),{cookie});assert.equal(lookup.status,404);assert.deepEqual(lab.local().users,before.users);assert.deepEqual(lab.local().products,before.products);
  const admin=await lab.login(0),payload='<img data-quality-xss src=x onerror="window.__qualityXss=1">';const stored=await lab.request('/api/products',{cookie:admin,method:'POST',body:{id:'qa-xss',barcode:'QA-XSS',name:payload,category:'QA',price:100,active:1,stock:100}});assert.equal(stored.status,200);
  const browser=await checkStoredXss(lab,payload);assert.equal(browser.executed,false);assert.equal(browser.injectedNodes,0);return {sqlLoginStatus:injection.status,sqlLookupStatus:lookup.status,browser,scope:'Login SQL, búsqueda SQL y XSS almacenado en nombre de producto; no cubre todas las entradas'};
 }finally{await lab.close();}
}));
