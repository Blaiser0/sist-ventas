import {mkdirSync,existsSync,writeFileSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {restrictFile} from '../src/db.js';
import {isIP} from 'node:net';
import {X509Certificate} from 'node:crypto';
export function setupTls(dir='data/tls',{hosts=['localhost','127.0.0.1']}={}){
 if(!hosts.length||hosts.some(h=>!isIP(h)&&!/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(h)))throw Error('Nombre/IP de certificado inválido');
 mkdirSync(dir,{recursive:true});const executable=process.env.OPENSSL_PATH||(existsSync('C:/Program Files/Git/usr/bin/openssl.exe')?'C:/Program Files/Git/usr/bin/openssl.exe':'openssl');
 const run=args=>{const result=spawnSync(executable,args,{encoding:'utf8',windowsHide:true});if(result.status!==0)throw Error('OpenSSL: '+(result.stderr||result.error?.message));};
 if(existsSync(join(dir,'central.crt'))&&existsSync(join(dir,'central.key'))&&existsSync(join(dir,'ca.crt'))){const cert=new X509Certificate(readFileSync(join(dir,'central.crt')));if(hosts.some(h=>!(isIP(h)?cert.checkIP(h):cert.checkHost(h))))throw Error('El certificado existente no cubre esos nombres; usa --dir con una carpeta nueva');return;}
 if(existsSync(join(dir,'ca.key'))||existsSync(join(dir,'central.key')))throw Error('Configuración TLS incompleta; conserva los archivos y revisa la carpeta antes de regenerar');
 writeFileSync(join(dir,'ca.cnf'),'[req]\ndistinguished_name=dn\nx509_extensions=ca_ext\nprompt=no\n[dn]\nCN=Nexo CA Academica Local\n[ca_ext]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign,cRLSign\nsubjectKeyIdentifier=hash\n');
 writeFileSync(join(dir,'central.cnf'),'[req]\ndistinguished_name=dn\nprompt=no\n[dn]\nCN='+hosts[0]+'\n[server_ext]\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\nsubjectAltName='+hosts.map(h=>(isIP(h)?'IP:':'DNS:')+h).join(',')+'\n');
 run(['req','-x509','-newkey','rsa:3072','-nodes','-sha256','-days','365','-config',resolve(dir,'ca.cnf'),'-keyout',resolve(dir,'ca.key'),'-out',resolve(dir,'ca.crt')]);restrictFile(join(dir,'ca.key'));
 run(['req','-new','-newkey','rsa:3072','-nodes','-sha256','-config',resolve(dir,'central.cnf'),'-keyout',resolve(dir,'central.key'),'-out',resolve(dir,'central.csr')]);restrictFile(join(dir,'central.key'));
 run(['x509','-req','-in',resolve(dir,'central.csr'),'-CA',resolve(dir,'ca.crt'),'-CAkey',resolve(dir,'ca.key'),'-CAcreateserial','-days','365','-sha256','-extfile',resolve(dir,'central.cnf'),'-extensions','server_ext','-out',resolve(dir,'central.crt')]);
 console.log('TLS local configurado: certificado firmado por CA propia; confianza limitada al cliente Nexo.');
}
if(process.argv[1]?.endsWith('secure-setup.js')){const arg=(n,f)=>{const i=process.argv.indexOf(n);return i<0?f:process.argv[i+1];};setupTls(arg('--dir','data/tls'),{hosts:arg('--hosts','localhost,127.0.0.1').split(',')});}
