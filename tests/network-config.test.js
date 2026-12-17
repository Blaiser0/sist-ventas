import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {X509Certificate} from 'node:crypto';
import {setupTls} from '../scripts/secure-setup.js';
import {updateCentralIp,updateBoxCentral} from '../src/network-config.js';

test('Cambio de IP conserva CA y claves y solo cambia perfiles/paquetes de esa central',()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-network-')),tls=join(root,'data/tls'),profiles=join(root,'config/cajas'),deploy=join(root,'data/deploy/red');setupTls(tls);mkdirSync(profiles,{recursive:true});mkdirSync(deploy,{recursive:true});
 const config={host:'0.0.0.0',port:4100,certPath:'data/tls/central.crt',keyPath:'data/tls/central.key'},profile={device:'sucursal-red-caja-02',central:'https://192.168.1.6:4100',database:'data/box.sqlite',caPath:'data/tls/ca.crt',port:3100};writeFileSync(join(root,'config/central.json'),JSON.stringify(config));writeFileSync(join(profiles,profile.device+'.json'),JSON.stringify(profile));
 writeFileSync(join(profiles,'otra-caja.json'),JSON.stringify({device:'otra-caja',central:'https://otra-central:4100',caPath:'no-existe.crt'}));
 const bundle={device:'sucursal-red-caja-03',central:profile.central,ca:readFileSync(join(tls,'ca.crt'),'utf8'),credential:'credencial-que-debe-conservarse',provision:{stock:100}};writeFileSync(join(deploy,'sucursal-red-caja-03.bundle.json'),JSON.stringify(bundle));
 const ca=readFileSync(join(tls,'ca.crt')),caKey=readFileSync(join(tls,'ca.key')),serverKey=readFileSync(join(tls,'central.key'));writeFileSync(join(root,'data/box.sqlite'),'NO MODIFICAR BASE');
 const result=updateCentralIp({root,ip:'127.0.0.2'});assert.equal(result.profiles,1);assert.equal(result.bundles,1);assert.equal(result.url,'https://127.0.0.2:4100');
 assert.equal(new X509Certificate(readFileSync(join(tls,'central.crt'))).checkIP('127.0.0.2'),'127.0.0.2');assert.deepEqual(readFileSync(join(tls,'ca.crt')),ca);assert.deepEqual(readFileSync(join(tls,'ca.key')),caKey);assert.deepEqual(readFileSync(join(tls,'central.key')),serverKey);assert.equal(readFileSync(join(root,'data/box.sqlite'),'utf8'),'NO MODIFICAR BASE');
 const next=JSON.parse(readFileSync(join(profiles,profile.device+'.json')));assert.deepEqual({...next,central:profile.central},profile);assert.equal(JSON.parse(readFileSync(join(deploy,'sucursal-red-caja-03.bundle.json'))).credential,bundle.credential);
 assert.equal(JSON.parse(readFileSync(join(profiles,'otra-caja.json'))).central,'https://otra-central:4100');
 assert.throws(()=>updateCentralIp({root,ip:'https://1.2.3.4:4100'}),/IPv4/);
});
test('Cambiar destino de una caja conserva su identidad, rutas y puerto y rechaza HTTP y traversal',()=>{
 const root=mkdtempSync(join(tmpdir(),'nexo-box-url-')),dir=join(root,'config/cajas');mkdirSync(dir,{recursive:true});const profile={device:'caja-03',central:'https://192.168.1.6:4100',database:'datos/ventas.sqlite',caPath:'datos/ca.crt',port:3100};const file=join(dir,'caja-03.json');writeFileSync(file,JSON.stringify(profile));
 updateBoxCentral({root,device:'caja-03',url:'https://40.0.1.70:4100'});const next=JSON.parse(readFileSync(file));assert.deepEqual({...next,central:profile.central},profile);
 assert.throws(()=>updateBoxCentral({root,device:'caja-03',url:'http://40.0.1.70:4100'}),/https/);assert.throws(()=>updateBoxCentral({root,device:'../caja-03',url:'https://40.0.1.70:4100'}),/identificador/);
});
