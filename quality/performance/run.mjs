import {fork,spawn} from 'node:child_process';
import {mkdtempSync,readFileSync,existsSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {until} from '../lib/lab.mjs';
import {reportRoot,provenance,save} from '../lib/report.mjs';
import {evaluate} from './evaluate.mjs';
import './build.mjs';
const full=process.argv.includes('--full'),only=process.argv.find(x=>/^REN-0[1-5]$/.test(x));
const ids=only?[only]:full?['REN-01','REN-02','REN-03','REN-04','REN-05']:['REN-01','REN-05'];
const java=process.env.QUALITY_JAVA||'java',jar=process.env.QUALITY_JMETER_JAR;
if(!jar)throw Error('Configura QUALITY_JMETER_JAR con ApacheJMeter.jar 5.6.3');
const javaVersion=spawn(java,['-version']);javaVersion.stderr.on('data',d=>process.stdout.write(d));await once(javaVersion,'exit');
let failed=false;
for(const id of ids){
 const dir=join(reportRoot,id);mkdirSync(dir,{recursive:true});const tmp=mkdtempSync(join(tmpdir(),'quality-perf-')),ready=join(tmp,'ready.json'),resources=[];let labRoot;
 const fixture=fork(resolve('quality/lib/server.mjs'),[ready],{stdio:['ignore','pipe','pipe','ipc']});fixture.on('message',m=>{if(m.type==='resource')resources.push(m);});let fixtureError='';fixture.stderr.on('data',x=>fixtureError+=x);fixture.stdout.resume();
 try{
  await until(()=>{if(fixture.exitCode!==null)throw Error('Laboratorio no disponible: '+fixtureError);return existsSync(ready);},120000);
  const config=JSON.parse(readFileSync(ready,'utf8')),levels=id==='REN-02'?[10,20,40]:[id==='REN-05'?5:10],results=[];labRoot=config.root;
  for(const users of levels){const seconds=id==='REN-04'?1800:id==='REN-02'?60:id==='REN-03'?90:120,level=join(dir,'users-'+users);mkdirSync(level,{recursive:true});
   const args=['-jar',resolve(jar),'-n','-t',resolve(`quality/performance/${id}.jmx`),'-l',join(level,'samples.jtl'),'-j',join(tmp,'jmeter.log'),'-e','-o',join(level,'html'),'-Jusers='+users,'-Jduration='+seconds,'-Jport='+config.port,'-Jaccounts='+config.accounts,'-Jjmeter.save.saveservice.output_format=csv','-Jjmeter.save.saveservice.timestamp_format=ms','-Jjmeter.save.saveservice.print_field_names=true','-Jjmeter.save.saveservice.thread_name=true'];
   const start=performance.now(),child=spawn(java,args,{stdio:['ignore','pipe','pipe'],windowsHide:true});let log='';child.stdout.on('data',d=>{log+=d;process.stdout.write(d);});child.stderr.on('data',d=>{log+=d;process.stderr.write(d);});
   const timer=setTimeout(()=>child.kill(),(seconds+180)*1000);const [code]=await once(child,'exit');clearTimeout(timer);writeFileSync(join(level,'execution.log'),log.replaceAll(config.accounts,'[cuentas temporales]'));
   if(code!==0)throw Error('JMeter terminó con código '+code);
   if(fixture.exitCode!==null)throw Error('El laboratorio terminó durante la carga: exit='+fixture.exitCode+', signal='+fixture.signalCode+', '+fixtureError);
   const result=evaluate(join(level,'samples.jtl'),{sale:id==='REN-05',duration:seconds,users});result.wallSeconds=(performance.now()-start)/1000;results.push(result);
  }
  const diagnostic=['REN-02','REN-03'].includes(id);let spike=null;
  if(id==='REN-03'){
   const {parseCsv}=await import('./evaluate.mjs'),rows=parseCsv(readFileSync(join(dir,'users-10','samples.jtl'),'utf8')).filter(x=>['ESTADO','PRODUCTO'].includes(x.label));const origin=Math.min(...rows.map(x=>Number(x.timeStamp)));
   spike=Object.fromEntries([['base',0,20],['subida',20,30],['pico',30,50],['recuperacion',50,90]].map(([name,a,b])=>{const selected=rows.filter(x=>{const t=(Number(x.timeStamp)-origin)/1000;return t>=a&&t<b;});const elapsed=selected.map(x=>Number(x.elapsed)).sort((a,b)=>a-b);return [name,{samples:selected.length,p95Ms:elapsed[Math.ceil(elapsed.length*.95)-1]??null,errors:selected.filter(x=>x.success!=='true').length}];}));if(Object.values(spike).some(x=>!x.samples))throw Error('Faltan muestras de una fase del pico');
  }
  const complete=results.every(r=>r.loginErrors===0&&Object.values(r.operations).every(o=>o.samples>0&&o.spanSeconds>=r.durationSeconds-2));
  const status=complete&&(diagnostic||results.every(r=>r.passed))?'passed':'failed';save(id+'.json',{...provenance(),id,status,diagnostic,results,spike,resources:{samples:resources.length,peakRssBytes:resources.reduce((n,r)=>Math.max(n,r.rssBytes),0),peakCpuPercent:resources.reduce((n,r)=>Math.max(n,r.cpuPercent),0),scope:'CPU y RSS del proceso Node (incluye worker), no consumo total del sistema'},firstExceededLevel:id==='REN-02'?(results.find(r=>!r.passed)?.users??'no alcanzado'):undefined,tool:'Apache JMeter 5.6.3'});if(status==='failed')failed=true;
 }catch(error){save(id+'.json',{...provenance(),id,status:'failed',error:error.message});failed=true;}
 finally{if(fixture.connected)fixture.send('stop');if(fixture.exitCode===null){const timer=setTimeout(()=>fixture.kill(),15000);await once(fixture,'exit').catch(()=>{});clearTimeout(timer);}writeFileSync(join(dir,'resources.json'),JSON.stringify(resources,null,2));writeFileSync(join(dir,'fixture-stderr.log'),fixtureError);if(labRoot?.startsWith(join(tmpdir(),'nexo-quality-')))rmSync(labRoot,{recursive:true,force:true,maxRetries:3,retryDelay:100});if(tmp.startsWith(join(tmpdir(),'quality-perf-')))rmSync(tmp,{recursive:true,force:true,maxRetries:3,retryDelay:100});}
}
if(failed)process.exitCode=1;
