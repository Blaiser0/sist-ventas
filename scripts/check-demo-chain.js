import {fetch} from 'undici';
import {readFileSync,writeFileSync} from 'node:fs';
const devices=['lima-norte','arequipa'].flatMap(branch=>Array.from({length:5},(_,i)=>`${branch}-caja-${String(i+1).padStart(2,'0')}`));
const report={date:new Date().toISOString(),status:'Pendiente',boxes:[]};
try{
 report.boxes=await Promise.all(devices.map(async device=>{
  const config=JSON.parse(readFileSync(`config/cajas/${device}.json`,'utf8')),url=`http://127.0.0.1:${config.port}`;
  const login=await fetch(url+'/api/login',{method:'POST',body:JSON.stringify({username:'cajero',password:'Caja2026!'}),signal:AbortSignal.timeout(5000)});if(!login.ok)throw Error('No se pudo acceder a '+device);const cookie=login.headers.get('set-cookie').split(';')[0];
  try{const response=await fetch(url+'/api/state',{headers:{Cookie:cookie},signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('Estado inválido: '+device);const state=await response.json();if(state.device!==device||!state.sync.connected)throw Error('Caja no conectada o identidad incorrecta: '+device);return {device,branch:state.branch.id,url,connected:true,sales:state.sales.length,pending:state.queue.length,encrypted:readFileSync(config.database).subarray(0,16).toString()!=='SQLite format 3\0'};}
  finally{await fetch(url+'/api/logout',{method:'POST',headers:{Cookie:cookie}});}
 }));
 if(report.boxes.some(b=>!b.encrypted))throw Error('Base sin cifrado');report.status='Aprobado';
}catch(e){report.status='Fallido';report.error=e.message;process.exitCode=1;}
finally{writeFileSync('docs/evidencia-demo-cadena.json',JSON.stringify(report,null,2));console.log(`${report.status}: ${report.boxes.length} cajas verificadas. No se crearon ventas.`);if(report.error)console.error(report.error);}
