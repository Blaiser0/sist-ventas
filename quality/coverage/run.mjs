import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,readdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

const out=resolve('quality/reports/coverage');mkdirSync(out,{recursive:true});
const raw=mkdtempSync(join(out,'v8-'));
const tests=readdirSync('tests').filter(file=>file.endsWith('.test.js')).sort().map(file=>'tests/'+file);
tests.push('quality/self/self.test.mjs','quality/reliability/reliability.test.mjs','quality/security/security.test.mjs');
const args=['--test','--test-concurrency=1','--experimental-test-coverage','--test-reporter=spec','--test-reporter-destination=stdout','--test-reporter=lcov','--test-reporter-destination='+join(out,'lcov.info'),...tests];
const env={...process.env,NODE_V8_COVERAGE:raw,QUALITY_REPORT_DIR:join(out,'quality-evidence')};
const child=spawn(process.execPath,args,{env,stdio:['ignore','pipe','pipe'],windowsHide:true});
let log='';for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>{log+=chunk;process.stdout.write(chunk);});
const [code,signal]=await once(child,'exit');writeFileSync(join(out,'tests.log'),log);
const report=readFileSync(join(out,'lcov.info'),'utf8');
if(!report.includes('SF:')||!report.includes('DA:'))throw Error('Las pruebas no generaron un LCOV válido');
const files=report.split('end_of_record').filter(block=>block.includes('SF:')).map(block=>{
 const lines=block.split('\n'),field=name=>Number(lines.find(line=>line.startsWith(name+':'))?.slice(name.length+1)||0);
 return {file:lines.find(line=>line.startsWith('SF:')).slice(3),lines:field('LF'),coveredLines:field('LH'),branches:field('BRF'),coveredBranches:field('BRH')};
});
writeFileSync(join(out,'coverage-summary.json'),JSON.stringify({date:new Date().toISOString(),node:process.version,exitCode:code,signal,tool:'Node.js Test Runner + V8 nativo + reporter LCOV',tests,raw,files},null,2)+'\n');
process.exitCode=code??1;
