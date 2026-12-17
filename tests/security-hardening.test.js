import test from 'node:test';
import assert from 'node:assert/strict';
import {apiRequestTarget,apiResponseHeaders} from '../src/async-box.js';
import {SyncEngine} from '../src/sync.js';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {labReadyFile} from '../quality/lib/ready.mjs';
import {localDevTools} from '../quality/security/browser.mjs';

test('Gateway: conserva rutas de venta y consulta sin aceptar destinos externos',()=>{
  assert.equal(apiRequestTarget('/api/sales'),'/api/sales');
  assert.equal(apiRequestTarget('/api/products/lookup?code=775000001'),'/api/products/lookup?code=775000001');
  for(const path of ['https://example.invalid/api/sales','//example.invalid/api/sales','/api/../../outside','/api/\\outside','/api/state\r\nX-Test: value'])assert.throws(()=>apiRequestTarget(path));
});
test('Gateway: conserva cookies y JSON sin reenviar redirecciones o claves de prototipo',()=>{
  const input=JSON.parse('{"content-type":"application/json","set-cookie":["pos_test=opaque; HttpOnly; SameSite=Strict"],"location":"https://example.invalid","__proto__":{"polluted":true},"constructor":"unsafe"}');
  const output=apiResponseHeaders(input);
  assert.equal(Object.getPrototypeOf(output),null);
  assert.equal(output['content-type'],'application/json');
  assert.deepEqual(output['set-cookie'],input['set-cookie']);
  assert.equal(Object.hasOwn(output,'location'),false);
  assert.equal(Object.hasOwn(output,'__proto__'),false);
  assert.equal(Object.hasOwn(output,'constructor'),false);
  assert.equal({}.polluted,undefined);
});
test('Sincronizacion: el temporizador registra un rechazo inesperado sin promesa no controlada',async()=>{
  const engine=new SyncEngine({},'http://127.0.0.1:1','synthetic-key');
  engine.tick=async()=>{throw Error('fallo controlado de prueba');};
  engine.start();
  try{await new Promise(resolve=>setImmediate(resolve));assert.equal(engine.state.connected,false);assert.equal(engine.state.lastError,'fallo controlado de prueba');}
  finally{engine.stop();}
});
test('Exportador SonarCloud: rechaza rutas CLI antes de escribir archivos o consultar la red',()=>{
  const result=spawnSync(process.execPath,['scripts/sonarcloud-evidence.mjs','../data'],{env:{...process.env,SONAR_TOKEN:'synthetic-test-token'},encoding:'utf8',windowsHide:true});
  assert.equal(result.status,1);
  assert.match(result.stderr,/Fase inválida/);
  assert.equal(result.stdout,'');
});
test('Laboratorio: solo admite ready.json dentro de su carpeta temporal reservada',()=>{
  const temporary=mkdtempSync(join(tmpdir(),'quality-perf-')),other=mkdtempSync(join(tmpdir(),'nexo-outside-'));
  try{
    assert.equal(labReadyFile(join(temporary,'ready.json')),join(temporary,'ready.json'));
    assert.throws(()=>labReadyFile(join(temporary,'other.json')));
    assert.throws(()=>labReadyFile(join(other,'ready.json')));
    assert.throws(()=>labReadyFile(join(temporary,'..','ready.json')));
  }finally{rmdirSync(temporary);rmdirSync(other);}
});
test('DevTools: conserva el canal local y rechaza hosts, protocolos y puertos ajenos',()=>{
  assert.equal(localDevTools('ws://127.0.0.1:43210/devtools/browser/test').hostname,'127.0.0.1');
  assert.equal(localDevTools('ws://127.0.0.1:43210/devtools/page/test','43210').port,'43210');
  for(const value of ['ws://example.invalid:43210/devtools/page/test','wss://127.0.0.1:43210/devtools/page/test','ws://user@127.0.0.1:43210/devtools/page/test'])assert.throws(()=>localDevTools(value));
  assert.throws(()=>localDevTools('ws://127.0.0.1:43211/devtools/page/test','43210'));
});
