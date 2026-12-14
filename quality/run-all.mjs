import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {resolve,join} from 'node:path';
import {mkdirSync,writeFileSync} from 'node:fs';
const root=resolve(process.env.QUALITY_REPORT_DIR||join('quality/reports/runs',new Date().toISOString().replace(/[:.]/g,'-'))),full=process.argv.includes('--full'),codes={};mkdirSync(root,{recursive:true});
async function run(name,args,area){console.log('\nEjecutando '+name);const child=spawn(process.execPath,args,{stdio:'inherit',env:{...process.env,QUALITY_REPORT_DIR:join(root,area)}});try{const [code]=await once(child,'exit');codes[name]=code??1;}catch{codes[name]=1;}return codes[name];}
await run('self',['quality/run-tests.mjs','self'],'self');
await run('reliability',['quality/run-tests.mjs','reliability'],'reliability');
await run('performance',['quality/performance/run.mjs',...(full?['--full']:[])],'performance');
await run('security-node',['quality/run-tests.mjs','security'],'security');
await run('audit',['quality/security/audit.mjs'],'security');
await run('zap',['quality/security/zap.mjs'],'security');
writeFileSync(join(root,'exit-codes.json'),JSON.stringify(codes,null,2));
await run('summary',['quality/summary.mjs',root],'self');
process.env.QUALITY_JOB_RESULTS=JSON.stringify({reliability:codes.reliability===0?'success':'failure',performance:codes.performance===0?'success':'failure',security:['security-node','audit','zap'].every(k=>codes[k]===0)?'success':'failure'});
await run('gate',['quality/gate.mjs',root,...(full?['--full']:[])],'self');
console.log('Evidencia: '+root);if(Object.values(codes).some(code=>code!==0))process.exitCode=1;
