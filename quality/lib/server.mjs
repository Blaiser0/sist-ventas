import {createLab,pause} from './lab.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {reportRoot} from './report.mjs';
import {labReadyFile} from './ready.mjs';
const ready=labReadyFile(process.argv[2]);
const lab=await createLab({sync:true});let stopping=false;
const accounts=ready+'.csv';
try{
 writeFileSync(accounts,'username,password\n'+lab.accounts.slice(1).map(u=>u.username+','+lab.password).join('\n'),{flag:'wx',mode:0o600});
 writeFileSync(ready,JSON.stringify({port:lab.port,accounts,root:lab.root}),{flag:'wx',mode:0o600});
}catch(error){await lab.close();throw error;}
let cpu=process.cpuUsage(),last=performance.now();
const monitor=setInterval(()=>{const now=performance.now(),next=process.cpuUsage();process.send?.({type:'resource',timestamp:Date.now(),cpuPercent:100*((next.user-cpu.user)+(next.system-cpu.system))/1000/(now-last),rssBytes:process.memoryUsage().rss});last=now;cpu=next;},1000);
async function stop(reason){if(stopping)return;stopping=true;console.error('QUALITY_LAB_STOP '+String(reason));clearInterval(monitor);const local=lab.local();if(local.ids.length){const dir=join(reportRoot,'REN-05');mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'persistence.json'),JSON.stringify({localIds:local.ids,centralIds:lab.remote().ids,pending:local.pending,capturedAt:new Date().toISOString()},null,2));}await lab.close();process.exit();}
const requestStop=reason=>{stop(reason).catch(error=>{console.error('QUALITY_LAB_STOP_FAILED '+error.message);process.exit(1);});};
process.on('SIGTERM',requestStop);process.on('SIGINT',requestStop);process.on('message',m=>{if(m==='stop')requestStop(m);});
// El padre posee el proceso; salir también cuando su IPC se desconecta.
process.on('disconnect',requestStop);
