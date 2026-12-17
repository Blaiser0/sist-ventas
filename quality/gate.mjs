import {readFileSync,readdirSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parseCsv,salesIntegrity} from './performance/evaluate.mjs';
export const allIds=[...Array.from({length:5},(_,i)=>'FIA-0'+(i+1)),...Array.from({length:5},(_,i)=>'REN-0'+(i+1)),...Array.from({length:6},(_,i)=>'SEG-0'+(i+1))];
const compareIds=(a,b)=>a<b?-1:a>b?1:0;
export function checkCase(r){
 if(!r||r.status!=='passed'||!r.commit||!Number.isFinite(Date.parse(r.date)))return false;
 if(r.id.startsWith('FIA')){
  const n=r.id==='FIA-04'?1:20;if(!Array.isArray(r.ids)||r.ids.length!==n||new Set(r.ids).size!==n||!Array.isArray(r.local?.ids)||JSON.stringify([...r.ids].sort(compareIds))!==JSON.stringify([...r.local.ids].sort(compareIds)))return false;
  if(['FIA-03','FIA-05'].includes(r.id)&&(!Number.isFinite(r.recoveryMs)||r.recoveryMs>120000||r.local.pending!==0||!Array.isArray(r.central?.ids)||JSON.stringify([...r.ids].sort(compareIds))!==JSON.stringify([...r.central.ids].sort(compareIds))))return false;
  if(['FIA-01','FIA-02'].includes(r.id)&&r.local.pending!==20)return false;
  if(r.id==='FIA-04'&&r.local.requests?.length!==1)return false;
  return r.id!=='FIA-05'||r.interrupted===true;
 }
 if(r.id.startsWith('REN')){
  if(!Array.isArray(r.results)||!r.results.length)return false;
  const levels=r.id==='REN-02'?[10,20,40]:[r.id==='REN-05'?5:10],duration=r.id==='REN-04'?1800:r.id==='REN-02'?60:r.id==='REN-03'?90:120;
  if(r.results.length!==levels.length)return false;
  for(let i=0;i<levels.length;i++){const result=r.results[i];if(result.users!==levels[i]||result.durationSeconds!==duration||result.warmupSeconds!==20||result.loginErrors!==0)return false;
   for(const label of r.id==='REN-05'?['VENTA']:['ESTADO','PRODUCTO']){const op=result.operations?.[label];if(!op||!Number.isInteger(op.samples)||op.samples<1||!Number.isFinite(op.spanSeconds)||op.spanSeconds<duration-2||!Number.isFinite(op.p95Ms)||op.p95Ms<0||!Number.isFinite(op.errorPercent)||op.errorPercent<0||op.errorPercent>100)return false;if(!['REN-02','REN-03'].includes(r.id)&&(op.p95Ms>(r.id==='REN-05'?3000:2000)||op.errorPercent>1))return false;}
  }
  if(r.id==='REN-04'&&!(r.resources?.samples>0&&r.resources.peakRssBytes>0&&Number.isFinite(r.resources.peakCpuPercent)))return false;
  if(r.id==='REN-05'&&(r.salesIntegrity?.passed!==true||r.salesIntegrity?.missingConfirmedSales!==0))return false;
  return r.id!=='REN-03'||['base','subida','pico','recuperacion'].every(k=>r.spike?.[k]?.samples>0);
 }
 if(r.id==='SEG-01')return r.authenticatedActiveResponses>0&&r.highUnresolved===0&&r.confirmedHigh===0&&r.protectedEndpoints?.length>=2;
 if(r.id==='SEG-02')return r.sqlLoginStatus===401&&r.sqlLookupStatus===404&&r.browser?.executed===false&&r.browser?.injectedNodes===0&&r.browser?.payloadShownAsText===true;
 if(r.id==='SEG-03')return r.withoutSession===401&&r.invalidSession===401;
 if(r.id==='SEG-04')return [r.productsStatus,r.usersStatus].every(s=>s>=400&&s<500)&&r.dataUnchanged===true;
 if(r.id==='SEG-05')return r.exitCode===0&&r.vulnerabilities?.high===0&&r.vulnerabilities?.critical===0;
 if(r.id==='SEG-06')return r.oldCookieStatus===401;
 return false;
}
export function evaluateGate(records,{full=false,jobs}={}){const ids=full?allIds:allIds.filter(id=>!['REN-02','REN-03','REN-04'].includes(id));const errors=[];if(jobs)for(const job of ['reliability','performance','security'])if(jobs[job]!=='success')errors.push(`Job ${job}: ${jobs[job]||'ausente'}`);
 const selected=ids.map(id=>{const matches=records.filter(r=>r.id===id);if(matches.length!==1||!checkCase(matches[0]))errors.push(`${id}: ausente, duplicado, inválido o no aprobado`);return matches[0];});const commits=new Set(selected.filter(Boolean).map(r=>r.commit));if(commits.size!==1)errors.push('Los reportes no pertenecen al mismo commit');return {mode:full?'completa':'parcial',required:ids,passed:errors.length===0,errors};}
export function readReports(root){
 const records=[];
 function walk(dir){
  if(!existsSync(dir))return;
  for(const entry of readdirSync(dir,{withFileTypes:true})){
   const path=join(dir,entry.name);if(entry.isDirectory()){walk(path);continue;}
   if(!/^(FIA|REN|SEG)-\d\d\.json$/.test(entry.name))continue;
   try{
    const r=JSON.parse(readFileSync(path,'utf8'));r.evidence=path;
    if(r.id==='REN-04'){
     const resources=JSON.parse(readFileSync(join(dirname(path),'REN-04','resources.json'),'utf8'));
     if(!Array.isArray(resources)||!resources.length||resources.some(x=>!Number.isFinite(x.rssBytes)||!Number.isFinite(x.cpuPercent)))throw Error('Métricas CPU/RAM ausentes o inválidas');
     r.resources={samples:resources.length,peakRssBytes:resources.reduce((n,x)=>Math.max(n,x.rssBytes),0),peakCpuPercent:resources.reduce((n,x)=>Math.max(n,x.cpuPercent),0)};
    }
    if(r.id==='REN-05'){
     const rows=parseCsv(readFileSync(join(dirname(path),'REN-05','users-5','samples.jtl'),'utf8'));
     r.salesIntegrity=salesIntegrity(rows);
     const db=JSON.parse(readFileSync(join(dirname(path),'REN-05','persistence.json'),'utf8'));
     if(!Array.isArray(db.localIds))throw Error('Falta verificación de persistencia');
     const local=new Set(db.localIds),confirmed=rows.filter(x=>['VENTA','WARM_VENTA'].includes(x.label)&&x.success==='true').map(x=>x.responseMessage?.slice('SALE_UUID:'.length));
     r.salesIntegrity.missingConfirmedSales=confirmed.filter(id=>!local.has(id)).length;
     r.salesIntegrity.localSales=db.localIds.length;
     r.salesIntegrity.localDuplicates=db.localIds.length-local.size;
     if(r.salesIntegrity.localDuplicates!==0)r.salesIntegrity.passed=false;
    }
    records.push(r);
   }catch(error){records.push({id:entry.name.slice(0,-5),status:'invalid',evidence:path,error:error.message});}
  }
 }
 walk(root);return records;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const root=resolve(process.argv[2]||'quality/reports/local'),records=readReports(root),result=evaluateGate(records,{full:process.argv.includes('--full'),jobs:process.env.QUALITY_JOB_RESULTS?JSON.parse(process.env.QUALITY_JOB_RESULTS):undefined});mkdirSync(root,{recursive:true});writeFileSync(join(root,'gate.json'),JSON.stringify({...result,caseResults:records.map(r=>({id:r.id,status:r.status,required:result.required.includes(r.id),valid:checkCase(r),evidence:r.evidence,...(r.salesIntegrity?{salesIntegrity:r.salesIntegrity}:{}),...(r.resources?{resources:r.resources}:{}),...(r.error?{error:r.error}:{})}))},null,2));console.log(JSON.stringify(result,null,2));if(!result.passed)process.exitCode=1;}
