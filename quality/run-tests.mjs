import {spawn} from 'node:child_process';
import {createWriteStream,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {once} from 'node:events';
import {reportRoot} from './lib/report.mjs';
const area=process.argv[2];if(!['reliability','security','self'].includes(area))throw Error('Área inválida');
mkdirSync(reportRoot,{recursive:true});const out=createWriteStream(join(reportRoot,area+'.tap'));
const child=spawn(process.execPath,['--test','--test-concurrency=1','--test-reporter=tap',`quality/${area}/${area}.test.mjs`],{stdio:['ignore','pipe','pipe']});
child.stdout.on('data',d=>{out.write(d);process.stdout.write(d);});child.stderr.on('data',d=>{out.write(d);process.stderr.write(d);});const [code]=await once(child,'exit');out.end();process.exitCode=code??1;
