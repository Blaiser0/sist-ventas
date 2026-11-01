import {openDb} from '../src/db.js';
import {prepareBranch,importBox} from '../src/deployment.js';
import {existsSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const db=openDb('data/central.sqlite');
try{for(const [branch,branchName,firstPort] of [['lima-norte','Lima Norte',3201],['arequipa','Arequipa',3206]]){
 const output=`data/deploy/${branch}`;
 if(!existsSync(output))prepareBranch(db,{branch,branchName,count:5,central:'https://127.0.0.1:4100',ca:readFileSync('data/tls/ca.crt','utf8'),output,stock:1000,firstPort});
 for(let i=1;i<=5;i++){const device=`${branch}-caja-${String(i).padStart(2,'0')}`;if(!existsSync(`config/cajas/${device}.json`))importBox(join(output,device+'.bundle.json'));}
}console.log('Demostración preparada: diez cajas independientes, dos sucursales; puertos 3201 a 3210. Inicia central y npm run demo:chain.');}finally{db.close();}
