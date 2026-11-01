import {randomBytes} from 'node:crypto';
import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {provisionRegister,validId} from './topology.js';
import {deviceSecret,restrictFile,openDb} from './db.js';
export function prepareBranch(db,{branch,branchName,count=10,central,ca,output,stock=1000,firstPort=3201}){
 if(!validId(branch)||branch.length>50||!Number.isInteger(count)||count<1||count>100||!Number.isInteger(firstPort)||firstPort<1024||firstPort+count>65536||!central?.startsWith('https://')||!ca.includes('BEGIN CERTIFICATE'))throw Error('Parámetros de despliegue inválidos');
 const address=new URL(central);if(address.username||address.password||address.pathname!=='/'||address.search||address.hash)throw Error('La URL central debe tener solo esquema, host y puerto');
 if(existsSync(output))throw Error('La carpeta de paquetes ya existe; usa una carpeta nueva');
 mkdirSync(output,{recursive:true});const profiles=[];
 for(let n=1;n<=count;n++){
  const device=`${branch}-caja-${String(n).padStart(2,'0')}`;provisionRegister(db,{device,branch,branchName,stock});
  let credential=db.prepare('SELECT sync_key FROM device_credentials WHERE device=?').get(device)?.sync_key;
  if(!credential){credential=randomBytes(32).toString('hex');db.prepare('INSERT INTO device_credentials(device,sync_key) VALUES (?,?)').run(device,credential);}
  const bundle={version:1,device,central,ca,credential,port:firstPort+n-1,provision:{branch,branchName,registerName:`Caja ${n}`,stock},products:db.prepare('SELECT * FROM products').all()};
  const path=join(output,device+'.bundle.json');writeFileSync(path,JSON.stringify(bundle,null,2),{flag:'wx',mode:0o600});restrictFile(path);profiles.push({device,path});
 }
 return profiles;
}
export function importBox(bundlePath,{root='data/devices',configDir='config/cajas'}={}){
 const bundle=JSON.parse(readFileSync(bundlePath,'utf8'));if(bundle.version!==1||!validId(bundle.device)||!bundle.provision||!bundle.central?.startsWith('https://')||!bundle.ca?.includes('BEGIN CERTIFICATE')||!Array.isArray(bundle.products))throw Error('Paquete de caja inválido');
 const dir=resolve(root,bundle.device),config=resolve(configDir,bundle.device+'.json');if(existsSync(config)||existsSync(join(dir,'box.sqlite')))throw Error('La caja ya está instalada; no se sobrescriben datos');
 mkdirSync(dir,{recursive:true});mkdirSync(dirname(config),{recursive:true});deviceSecret(dir,bundle.device,bundle.credential);
 const database=join(dir,'box.sqlite'),caPath=join(dir,'central-ca.crt'),db=openDb(database);
 try{
  for(const p of bundle.products){db.prepare('INSERT OR IGNORE INTO categories VALUES (?)').run(p.category);db.prepare('INSERT INTO products VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET barcode=excluded.barcode,name=excluded.name,category=excluded.category,price=excluded.price,active=excluded.active').run(p.id,p.barcode,p.name,p.category,p.price,p.active);}
  provisionRegister(db,{...bundle.provision,device:bundle.device});
 }finally{db.close();}
 writeFileSync(caPath,bundle.ca,{flag:'wx'});writeFileSync(config,JSON.stringify({device:bundle.device,central:bundle.central,port:bundle.port,database,caPath,provision:bundle.provision},null,2),{flag:'wx'});
 return {device:bundle.device,config,database};
}
