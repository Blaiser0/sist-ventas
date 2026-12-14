// Nuevo laboratorio independiente: no importa pruebas, métricas ni fixtures históricos.
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {openDb,passwordHash} from '../../src/db.js';
import {provisionRegister} from '../../src/topology.js';
import {centralServer} from '../../src/central.js';
import {startAsyncBox} from '../../src/async-box.js';
import {Agent,fetch} from 'undici';

export const pause=ms=>new Promise(r=>setTimeout(r,ms));
export async function until(fn,limit=120000){const start=performance.now();while(performance.now()-start<limit){const result=await fn();if(result)return result;await pause(100);}throw Error(`Condición no alcanzada en ${limit} ms`);}
export async function createLab({sync=true,users=40}={}){
 const root=mkdtempSync(join(tmpdir(),'nexo-quality-')),tlsDir=join(root,'tls');mkdirSync(tlsDir);
 const openssl=process.env.QUALITY_OPENSSL||(process.platform==='win32'?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl');
 function ssl(args){const r=spawnSync(openssl,args,{cwd:tlsDir,encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('OpenSSL de laboratorio: '+r.stderr);}
 ssl(['req','-x509','-newkey','rsa:2048','-nodes','-keyout','ca.key','-out','ca.crt','-days','2','-subj','/CN=NEXO quality temporary CA']);
 ssl(['req','-newkey','rsa:2048','-nodes','-keyout','server.key','-out','server.csr','-subj','/CN=localhost']);
 writeFileSync(join(tlsDir,'extensions.cnf'),'subjectAltName=DNS:localhost,IP:127.0.0.1\nextendedKeyUsage=serverAuth\n');
 ssl(['x509','-req','-in','server.csr','-CA','ca.crt','-CAkey','ca.key','-CAcreateserial','-out','server.crt','-days','2','-extfile','extensions.cnf']);
 const tls={cert:readFileSync(join(tlsDir,'server.crt')),key:readFileSync(join(tlsDir,'server.key'))},key=randomBytes(32).toString('hex'),password=randomBytes(18).toString('hex'),device='quality-box',accounts=[{id:randomUUID(),username:'qualityadmin',name:'QA admin',role:'administrador'},...Array.from({length:users},(_,i)=>({id:randomUUID(),username:'quality'+i,name:'QA '+i,role:'cajero'}))];
 const localPath=join(root,'local','box.sqlite'),centralPath=join(root,'central','central.sqlite');
 const hash=passwordHash(password);
 for(const path of [localPath,centralPath]){const db=openDb(path);db.prepare('DELETE FROM users').run();for(const a of accounts)db.prepare('INSERT INTO users VALUES (?,?,?,?,?,1)').run(a.id,a.username,a.name,hash,a.role);
  db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1')").run();provisionRegister(db,{device,branch:'quality',branchName:'Laboratorio QA',stock:1000000});
  db.prepare('INSERT INTO device_credentials(device,sync_key,active) VALUES (?,?,1)').run(device,key);
  for(const a of accounts.slice(1)){db.prepare('INSERT INTO account_profiles VALUES (?,?)').run(a.id,accounts[0].id);db.prepare('INSERT INTO cashier_stocks(device,owner,product_id,quantity) VALUES (?,?,?,?)').run(device,a.id,'775000001',1000000);}
  db.close();
 }
 let central,centralPort=0,box,boxPort=0;
 const agent=new Agent({connect:{ca:readFileSync(join(tlsDir,'ca.crt')),rejectUnauthorized:true}});
 async function startCentral(){central=centralServer({path:centralPath,key,port:centralPort,tls});await once(central.server,'listening');centralPort=central.server.address().port;}
 async function stopCentral(){if(!central)return;const old=central;central=null;const closed=new Promise(r=>old.server.close(r));old.server.closeAllConnections();await closed;old.db.close();}
 async function startBox(){box=await startAsyncBox({path:localPath,device,key,port:boxPort,sync,central:`https://127.0.0.1:${centralPort}`,caPath:join(tlsDir,'ca.crt')});boxPort=box.server.address().port;}
 async function stopBox(){if(box){await box.close();box=null;}}
 async function request(path,{cookie,method='GET',body,central:remote=false}={}){const response=await fetch((remote?`https://127.0.0.1:${centralPort}`:`http://127.0.0.1:${boxPort}`)+path,{method,dispatcher:remote?agent:undefined,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(15000)});let data;try{data=await response.json();}catch{data=null;}return {status:response.status,data,cookie:response.headers.get('set-cookie')?.split(';')[0]};}
 async function login(index=1){const r=await request('/api/login',{method:'POST',body:{username:accounts[index].username,password}});if(r.status!==200||!r.cookie)throw Error('Login sintético no disponible');return r.cookie;}
 function snapshot(path){const db=openDb(path);try{const hash=createHash('sha256');for(const table of ['users','shared_users','products','stocks','cashier_stocks'])hash.update(JSON.stringify(db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()));return {mutationDigest:hash.digest('hex'),ids:db.prepare('SELECT id FROM sales ORDER BY id').all().map(x=>x.id),requests:db.prepare('SELECT id,sale_id FROM checkout_requests').all(),pending:db.prepare('SELECT count(*) n FROM outbox').get().n,products:db.prepare('SELECT * FROM products ORDER BY id').all(),users:db.prepare('SELECT id,username,role,active FROM users ORDER BY id').all()};}finally{db.close();}}
 async function sell(cookie,requestId=randomUUID()){const r=await request('/api/sales',{method:'POST',cookie,body:{requestId,items:[{productId:'775000001',quantity:1}],cash:1000}});if(r.status!==201)throw Error('Venta rechazada: '+JSON.stringify(r.data));return r.data.id;}
 try{await startCentral();await startBox();}catch(e){await stopBox();await stopCentral();await agent.close();throw e;}
 return {root,password,accounts,get port(){return boxPort;},get central(){return central;},request,login,sell,startCentral,stopCentral,startBox,stopBox,local:()=>snapshot(localPath),remote:()=>snapshot(centralPath),async close(){await stopBox();await stopCentral();await agent.close();if(!root.startsWith(join(tmpdir(),'nexo-quality-')))throw Error('Ruta temporal inválida');rmSync(root,{recursive:true,force:true});}};
}
