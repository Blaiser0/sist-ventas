import {mkdirSync,writeFileSync,readdirSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import os from 'node:os';
import {createHash} from 'node:crypto';
import {gitBinary} from './tools.mjs';
export function sourceHash(){const hash=createHash('sha256');function visit(dir){for(const e of readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){const path=join(dir,e.name);if(e.isDirectory())visit(path);else hash.update(path.replaceAll('\\','/')).update(readFileSync(path));}}visit('src');visit('public');for(const f of ['package.json','package-lock.json'])hash.update(f).update(readFileSync(f));return hash.digest('hex');}
export const reportRoot=resolve(process.env.QUALITY_REPORT_DIR||'quality/reports/local');
export function provenance(){let commit='unavailable',dirty=true;try{commit=execFileSync(gitBinary,['rev-parse','HEAD'],{encoding:'utf8'}).trim();dirty=!!execFileSync(gitBinary,['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim();}catch{}return {commit,sourceHash:sourceHash(),dirty,date:new Date().toISOString(),node:process.version,platform:os.platform(),release:os.release(),arch:os.arch(),cpus:os.cpus().length,memoryBytes:os.totalmem(),runner:process.env.RUNNER_NAME||os.hostname(),runUrl:process.env.GITHUB_RUN_ID?`${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`:null};}
export function save(name,data){mkdirSync(reportRoot,{recursive:true});writeFileSync(join(reportRoot,name),JSON.stringify(data,null,2));}
export async function record(id,fn){const start=performance.now();let result;try{result={id,status:'passed',...await fn()};}catch(error){result={id,status:'failed',error:error.message};throw error;}finally{save(id+'.json',{...provenance(),...result,durationMs:performance.now()-start});}}
