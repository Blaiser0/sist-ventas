import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {save,provenance} from '../lib/report.mjs';
const child=process.platform==='win32'?spawn('cmd.exe',['/d','/s','/c','npm audit --json --audit-level=high']):spawn('npm',['audit','--json','--audit-level=high']);let out='',err='';child.stdout.on('data',x=>out+=x);child.stderr.on('data',x=>err+=x);const [code]=await once(child,'exit');let audit;try{audit=JSON.parse(out);}catch{audit={invalidOutput:true};}
save('npm-audit.json',audit);const v=audit.metadata?.vulnerabilities,passed=code===0&&v&&v.high===0&&v.critical===0&&!audit.error;
save('SEG-05.json',{...provenance(),id:'SEG-05',status:passed?'passed':'failed',exitCode:code,vulnerabilities:v||null,error:audit.error||(!v?err||'Respuesta inválida':undefined)});if(!passed)process.exitCode=1;
