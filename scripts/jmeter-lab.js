import {mkdirSync,mkdtempSync,existsSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname,relative,isAbsolute} from 'node:path';
import {randomBytes} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';
import Database from 'better-sqlite3-multiple-ciphers';
import {openDb,databaseKey,restrictFile} from '../src/db.js';
import {centralServer} from '../src/central.js';
import {startAsyncBox} from '../src/async-box.js';
import {setupTls} from './secure-setup.js';
import {createSharedUser,userFeed,applyUserFeed} from '../src/shared-users.js';
import {allocateStock,receiveAllocation} from '../src/cashier-stock.js';
import {provisionRegister} from '../src/topology.js';
import {sales} from '../src/domain.js';
import {serve,json,body} from '../src/http.js';

const root=resolve('data/pruebas-jmeter'),initial=100000;
const listen=s=>new Promise((yes,no)=>{if(s.listening)return yes();s.once('listening',yes);s.once('error',no);});
function safeDir(dir){const target=resolve(dir),part=relative(root,target);if(!part||part.startsWith('..')||isAbsolute(part))throw Error('El laboratorio solo usa subcarpetas nuevas de data/pruebas-jmeter');return target;}
export async function startLab({dir,boxes=1,online=true,basePort=43101,centralPort=44100,controlPort=44200}={}){
 if(!Number.isInteger(boxes)||boxes<1||boxes>10)throw Error('Usa de 1 a 10 cajas');
 mkdirSync(root,{recursive:true});dir=dir?safeDir(dir):mkdtempSync(join(root,'lab-'));
 if(existsSync(dir)&&readdirSync(dir).length)throw Error('La carpeta de ensayo ya contiene datos; no se reutiliza');mkdirSync(dir,{recursive:true});
 const token=randomBytes(32).toString('hex'),centralKey=randomBytes(32).toString('hex'),password=randomBytes(24).toString('base64url'),boxInfo=[],workers=[];
 let central,control,closing=false;
 async function offline(){if(central?.server.listening){central.server.closeAllConnections();await new Promise(r=>central.server.close(r));}}
 async function onlineCentral(){if(!central.server.listening){central.server.listen(centralPort,'127.0.0.1');await listen(central.server);}}
 function localData(info){const db=new Database(info.path,{readonly:true,fileMustExist:true});try{db.pragma("cipher='chacha20'");db.key(databaseKey(dirname(info.path)));const rows=sales(db,info.key);return {device:info.device,ids:rows.map(s=>s.id),sales:rows.length,pending:db.prepare('SELECT count(*) n FROM outbox').get().n,stock:db.prepare('SELECT quantity FROM cashier_stocks WHERE device=? AND owner=? AND product_id=?').get(info.device,info.userId,'775000001')?.quantity};}finally{db.close();}}
 function status(){const locals=boxInfo.map(localData),received=sales(central.db,id=>boxInfo.find(b=>b.device===id)?.key||centralKey),ids=locals.flatMap(b=>b.ids),centralIds=new Set(received.map(s=>s.id));return {online:central.server.listening,localSales:ids.length,centralSales:received.length,pending:locals.reduce((n,b)=>n+b.pending,0),localDuplicates:ids.length-new Set(ids).size,missing:ids.filter(id=>!centralIds.has(id)).length,unexpected:received.filter(s=>!ids.includes(s.id)).length,stockCorrect:locals.every(b=>b.stock===initial-b.sales)&&boxInfo.every(b=>central.db.prepare('SELECT quantity FROM cashier_stocks WHERE device=? AND owner=? AND product_id=?').get(b.device,b.userId,'775000001')?.quantity===initial-received.filter(s=>s.device===b.device).length),boxes:locals.map(({ids,...b})=>b)};}
 async function close(){if(closing)return;closing=true;for(const worker of workers)await worker.close();if(control?.listening){control.closeAllConnections();await new Promise(r=>control.close(r));}await offline();central?.db.close();}
 try{
  setupTls(join(dir,'tls'));
  central=centralServer({path:join(dir,'central.sqlite'),key:centralKey,port:centralPort,tls:{cert:readFileSync(join(dir,'tls/central.crt')),key:readFileSync(join(dir,'tls/central.key'))}});await listen(central.server);centralPort=central.server.address().port;
  central.db.prepare("UPDATE users SET role='superadmin' WHERE username='admin'").run();central.db.prepare("INSERT INTO settings VALUES ('user_stock_v1','1')").run();
  const sa=central.db.prepare("SELECT * FROM users WHERE username='admin'").get(),manager=createSharedUser(central.db,{account:{name:'Administrador de ensayo',username:'jefeensayo',role:'administrador',password}},sa);
  for(let i=0;i<boxes;i++){
   const suffix=String(i+1).padStart(2,'0'),device='ensayo-caja-'+suffix,key=randomBytes(32).toString('hex'),provision={branch:'ensayo',branchName:'Tienda de ensayo',stock:1000000};
   provisionRegister(central.db,{...provision,device});central.db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run(device,key);
   const cashier=createSharedUser(central.db,{account:{name:'Cajero '+suffix,username:'cajero'+suffix,role:'cajero',password}},manager);
   boxInfo.push({device,key,path:join(dir,device,'box.sqlite'),userId:cashier.id,provision,port:basePort+i});
  }
  for(const info of boxInfo){const db=openDb(info.path);try{provisionRegister(db,{...info.provision,device:info.device});applyUserFeed(db,userFeed(central.db,info.device,info.key),info.device,info.key);allocateStock(db,info.device,manager,{userId:info.userId,productId:'775000001',quantity:initial},info.key);const grant=db.prepare('SELECT * FROM stock_allocations').get();receiveAllocation(central.db,{payload:JSON.parse(grant.payload),signature:grant.signature},info.key);db.prepare("UPDATE stock_allocations SET status='sincronizada'").run();}finally{db.close();}}
  if(!online)await offline();
  for(const info of boxInfo)workers.push(await startAsyncBox({path:info.path,device:info.device,key:info.key,port:info.port,central:`https://127.0.0.1:${centralPort}`,caPath:join(dir,'tls/ca.crt')}));
  control=serve(async(req,res)=>{if(req.headers.authorization!==`Bearer ${token}`)return json(res,401,{error:'Control de ensayo no autorizado'});if(req.method!=='POST')return json(res,405,{error:'Usa el controlador de ensayo'});await body(req);if(req.url==='/offline')await offline();else if(req.url==='/online')await onlineCentral();else if(req.url!=='/status')return json(res,404,{error:'Acción desconocida'});return json(res,200,status());},controlPort);await listen(control);
  const accountsFile=join(dir,'accounts.json');writeFileSync(accountsFile,JSON.stringify({password}),{flag:'wx',mode:0o600});restrictFile(accountsFile);
  writeFileSync(join(dir,'control.json'),JSON.stringify({token,port:control.address().port,basePort,boxes},null,2),{mode:0o600});
  return {dir,status,close,password,accountsFile,urls:workers.map(w=>`http://127.0.0.1:${w.server.address().port}`)};
 }catch(e){await close();throw e;}
}

export async function command(action,dir){const file=join(safeDir(dir),'control.json'),config=JSON.parse(readFileSync(file,'utf8'));
 const call=async route=>{const r=await fetch(`http://127.0.0.1:${config.port}/${route}`,{method:'POST',headers:{Authorization:`Bearer ${config.token}`,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(30000)});const data=await r.json();if(!r.ok)throw Error(data.error);return data;};
 if(action==='recover'){const start=performance.now();await call('online');let data;do{data=await call('status');if(!data.pending&&data.missing===0)break;if(performance.now()-start>=300000)break;await new Promise(r=>setTimeout(r,250));}while(true);const elapsedMs=performance.now()-start;return {...data,elapsedMs,passed:elapsedMs<300000&&data.pending===0&&data.missing===0&&data.unexpected===0&&data.localDuplicates===0&&data.stockCorrect};}
 return call(action);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const action=process.argv[2],arg=(name,fallback)=>{const i=process.argv.indexOf(name);return i<0?fallback:process.argv[i+1];};
 if(action==='start'){const lab=await startLab({dir:arg('--dir'),boxes:Number(arg('--boxes','1')),online:!process.argv.includes('--offline')});console.log('LAB_READY '+lab.dir);let stopping=false;for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(stopping)return;stopping=true;await lab.close();});}
 else if(['status','offline','online','recover'].includes(action)){const result=await command(action,arg('--dir'));console.log(JSON.stringify(result,null,2));if(result.passed===false)process.exitCode=1;}
 else throw Error('Uso: node scripts/jmeter-lab.js start|status|offline|online|recover --dir data/pruebas-jmeter/carpeta-nueva');
}
