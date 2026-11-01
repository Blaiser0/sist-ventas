import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fetch} from 'undici';
import {centralServer} from '../src/central.js';
import {trustedAgent} from '../src/tls.js';
import {setupTls} from '../scripts/secure-setup.js';
import {openDb} from '../src/db.js';
import {provisionRegister,bindLocalIdentity} from '../src/topology.js';
test('Central de red: TLS obligatorio, escucha configurable y aislamiento de identidad local',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexo-network-')),report={date:new Date().toISOString(),status:'Pendiente'};let central,agent;
 try{
  assert.throws(()=>centralServer({host:'0.0.0.0',path:join(dir,'denied.sqlite'),key:'test'}),/requiere TLS/);
  setupTls(join(dir,'tls'));const tls={cert:readFileSync(join(dir,'tls','central.crt')),key:readFileSync(join(dir,'tls','central.key'))};central=centralServer({path:join(dir,'central.sqlite'),port:0,key:'network-test-key',host:'0.0.0.0',tls});await new Promise(r=>central.server.listening?r():central.server.once('listening',r));assert.equal(central.server.address().address,'0.0.0.0');agent=trustedAgent(join(dir,'tls','ca.crt'));const response=await fetch(`https://127.0.0.1:${central.server.address().port}/health`,{dispatcher:agent});assert.equal(response.status,200);await response.json();
  const db=openDb(':memory:');try{provisionRegister(db,{device:'tienda-x-caja-01',branch:'tienda-x',branchName:'Tienda X'});bindLocalIdentity(db,'tienda-x-caja-01');assert.throws(()=>bindLocalIdentity(db,'tienda-x-caja-02'),/otra caja/);assert.throws(()=>provisionRegister(db,{device:'tienda-x-caja-01',branch:'tienda-y',branchName:'Tienda Y'}),/reasignar/);}finally{db.close();}
  report.status='Aprobado';report.tlsRequired=true;report.boundToAllInterfaces=true;report.httpsLoopbackValidated=true;report.localIdentityIsolation=true;report.scope='Listener 0.0.0.0 verificado desde loopback; no prueba diez equipos físicos ni firewall LAN';
 }catch(e){report.status='Fallido';report.error=e.message;throw e;}
 finally{await agent?.close();if(central){await new Promise(r=>central.server.close(r));central.db.close();}writeFileSync('docs/evidencia-red-cadena.json',JSON.stringify(report,null,2));}
});
