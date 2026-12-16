import {readFileSync,writeFileSync,existsSync,readdirSync,mkdtempSync,mkdirSync} from 'node:fs';
import {resolve,join,dirname,relative,isAbsolute,basename} from 'node:path';
import {X509Certificate,createPrivateKey,randomBytes} from 'node:crypto';
import {isIP} from 'node:net';
import {spawnSync} from 'node:child_process';
import {restrictFile} from './db.js';

const parse=file=>JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,''));
function inside(root,path){const part=relative(root,path);if(part.startsWith('..')||isAbsolute(part))throw Error('La configuración TLS debe estar dentro de la carpeta del proyecto');return path;}
function walk(dir){if(!existsSync(dir))return [];return readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(join(dir,e.name)):e.isFile()?[join(dir,e.name)]:[]);}
export function centralUrl(value){const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('Usa una dirección como https://192.168.1.10:4100');return url.origin;}
function saveBackup(folder,file){const backup=join(folder,randomBytes(4).toString('hex')+'-'+basename(file));writeFileSync(backup,readFileSync(file),{flag:'wx',mode:0o600});restrictFile(backup);}

export function updateCentralIp({ip,root=process.cwd()}={}){
 if(isIP(ip)!==4)throw Error('Indica una IP IPv4 válida, sin https ni puerto');root=resolve(root);
 const configPath=join(root,'config/central.json'),config=existsSync(configPath)?parse(configPath):{};
 const certPath=inside(root,resolve(root,config.certPath||'data/tls/central.crt')),keyPath=inside(root,resolve(root,config.keyPath||'data/tls/central.key')),caPath=join(dirname(certPath),'ca.crt'),caKeyPath=join(dirname(certPath),'ca.key');
 for(const file of [certPath,keyPath,caPath,caKeyPath])if(!existsSync(file))throw Error('Falta un archivo TLS de la instalación original: '+basename(file)+'. No se regeneraron claves.');
 const previous=new X509Certificate(readFileSync(certPath)),ca=new X509Certificate(readFileSync(caPath)),key=createPrivateKey(readFileSync(keyPath));
 if(!ca.checkPrivateKey(createPrivateKey(readFileSync(caKeyPath)))||!previous.verify(ca.publicKey)||!previous.checkPrivateKey(key))throw Error('La CA, certificado o claves originales no coinciden');
 const port=Number(config.port||4100);if(!Number.isInteger(port)||port<1||port>65535)throw Error('Puerto central inválido');
 const url=centralUrl(`https://${ip}:${port}`),changes=[];
 for(const file of walk(join(root,'config/cajas')).filter(p=>p.endsWith('.json'))){const profile=parse(file);if(!profile.caPath)continue;const trusted=resolve(root,profile.caPath);if(existsSync(trusted)&&new X509Certificate(readFileSync(trusted)).fingerprint256===ca.fingerprint256&&profile.central!==url)changes.push({file,data:{...profile,central:url},kind:'perfil'});}
 for(const file of walk(join(root,'data/deploy')).filter(p=>p.endsWith('.bundle.json'))){const bundle=parse(file);if(bundle.ca&&new X509Certificate(bundle.ca).fingerprint256===ca.fingerprint256&&bundle.central!==url)changes.push({file,data:{...bundle,central:url},kind:'paquete'});}
 const backupRoot=join(root,'data/cambios-red');mkdirSync(backupRoot,{recursive:true});const backup=mkdtempSync(join(backupRoot,'cambio-'));
 const names=new Set(['DNS:localhost','IP:127.0.0.1',`IP:${ip}`]);
 for(const item of (previous.subjectAltName||'').split(/,\s*/)){if(item.startsWith('DNS:')&&/^[a-zA-Z0-9.-]+$/.test(item.slice(4)))names.add(item);else if(item.startsWith('IP Address:')&&isIP(item.slice(11)))names.add('IP:'+item.slice(11));}
 const days=Math.min(365,Math.floor((Date.parse(ca.validTo)-Date.now())/86400000));if(days<1)throw Error('La CA está vencida o próxima a vencer; requiere revisión antes de emitir otro certificado');
 const configuration=join(backup,'servidor.cnf'),csr=join(backup,'servidor.csr'),renewedPath=join(backup,'central-nuevo.crt');
 writeFileSync(configuration,'[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN=localhost\n[server_ext]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName='+[...names].join(',')+'\n');
 const executable=process.env.OPENSSL_PATH||(existsSync('C:/Program Files/Git/usr/bin/openssl.exe')?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl');
 const run=args=>{const r=spawnSync(executable,args,{encoding:'utf8',windowsHide:true});if(r.status!==0)throw Error('OpenSSL: '+(r.stderr||r.error?.message||'no se pudo emitir el certificado'));};
 run(['req','-new','-key',keyPath,'-config',configuration,'-out',csr]);
 run(['x509','-req','-in',csr,'-CA',caPath,'-CAkey',caKeyPath,'-set_serial','0x'+randomBytes(16).toString('hex'),'-days',String(days),'-sha256','-extfile',configuration,'-extensions','server_ext','-out',renewedPath]);
 const renewed=readFileSync(renewedPath),cert=new X509Certificate(renewed);if(!cert.checkIP(ip)||!cert.verify(ca.publicKey)||!cert.checkPrivateKey(key))throw Error('No se validó el certificado nuevo');
 const nextConfig={...config,host:'0.0.0.0',port,certPath:relative(root,certPath).replaceAll('\\','/'),keyPath:relative(root,keyPath).replaceAll('\\','/'),publicUrl:url};
 saveBackup(backup,certPath);if(existsSync(configPath))saveBackup(backup,configPath);for(const change of changes)saveBackup(backup,change.file);
 writeFileSync(certPath,renewed);mkdirSync(dirname(configPath),{recursive:true});writeFileSync(configPath,JSON.stringify(nextConfig,null,2));for(const change of changes)writeFileSync(change.file,JSON.stringify(change.data,null,2));
 return {url,panel:url+'/admin/',profiles:changes.filter(c=>c.kind==='perfil').length,bundles:changes.filter(c=>c.kind==='paquete').length,backup,caUnchanged:true,restartRequired:true};
}

export function updateBoxCentral({url,device,root=process.cwd()}={}){
 url=centralUrl(url);if(!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(device||''))throw Error('Indica el identificador de la caja con --device');
 const file=join(resolve(root),'config/cajas',device+'.json');if(!existsSync(file))throw Error('No existe el perfil de esa caja en esta laptop');const profile=parse(file);
 if(profile.central===url)return {url,device,changed:false,restartRequired:true};
 const backup=file+'.red-'+Date.now()+'.bak';writeFileSync(backup,readFileSync(file),{flag:'wx',mode:0o600});restrictFile(backup);writeFileSync(file,JSON.stringify({...profile,central:url},null,2));return {url,device,changed:true,backup,restartRequired:true};
}
