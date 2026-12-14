// Comprobación auxiliar del JMX/Groovy. NO es REN-05 ni demuestra sus umbrales.
import {createLab} from '../lib/lab.mjs';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {parseCsv,salesIntegrity} from './evaluate.mjs';
import {provenance,reportRoot,save} from '../lib/report.mjs';
const lab=await createLab({sync:false,users:2});
try{
 mkdirSync(reportRoot,{recursive:true});const accounts=join(lab.root,'accounts.csv');writeFileSync(accounts,'username,password\n'+lab.accounts.slice(1).map(a=>a.username+','+lab.password).join('\n'),{mode:0o600});
 const args=['-jar',resolve(process.env.QUALITY_JMETER_JAR),'-n','-t',resolve('quality/performance/REN-05.jmx'),'-l',join(reportRoot,'samples.jtl'),'-j',join(lab.root,'jmeter.log'),'-Jport='+lab.port,'-Jusers=1','-Jduration=2','-Jaccounts='+accounts];
 const child=spawn(process.env.QUALITY_JAVA||'java',args,{stdio:'inherit',windowsHide:true});const [code]=await once(child,'exit');
 const rows=parseCsv(readFileSync(join(reportRoot,'samples.jtl'),'utf8')),integrity=salesIntegrity(rows),local=new Set(lab.local().ids),ids=rows.filter(r=>['VENTA','WARM_VENTA'].includes(r.label)&&r.success==='true').map(r=>r.responseMessage.slice('SALE_UUID:'.length));
 const passed=code===0&&integrity.passed&&ids.every(id=>local.has(id));save('validation.json',{...provenance(),purpose:'Auxiliar: compilación JMX/Groovy y correlación UUID/SQLite. No es un resultado REN.',exitCode:code,integrity,persisted:local.size,passed});if(!passed)process.exitCode=1;
}finally{await lab.close();}
