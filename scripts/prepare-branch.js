import {openDb} from '../src/db.js';
import {prepareBranch} from '../src/deployment.js';
import {readFileSync} from 'node:fs';
const arg=(n,f)=>{const i=process.argv.indexOf(n);return i<0?f:process.argv[i+1];};
const branch=arg('--branch','lima'),db=openDb(arg('--database','data/central.sqlite'));
try{const profiles=prepareBranch(db,{branch,branchName:arg('--name',branch),count:Number(arg('--count','10')),central:arg('--central','https://127.0.0.1:4100'),ca:readFileSync(arg('--ca','data/tls/ca.crt'),'utf8'),output:arg('--output',`data/deploy/${branch}`),stock:Number(arg('--stock','1000')),firstPort:Number(arg('--first-port','3201'))});console.log(`${profiles.length} cajas configuradas. Paquetes privados en ${arg('--output',`data/deploy/${branch}`)}. No publiques sus credenciales.`);}finally{db.close();}
