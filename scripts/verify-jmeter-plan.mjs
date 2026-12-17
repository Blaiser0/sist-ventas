// Verificación corta del plan con una instalación local de JMeter y Java.
import {startLab,command} from './jmeter-lab.js';
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
const java=process.argv[2],jar=process.argv[3];if(!java||!jar)throw Error('Indica ejecutable Java y ApacheJMeter.jar');
const users=Number(process.argv[4]||'1'),loops=Number(process.argv[5]||'3');
const output=resolve('data/pruebas-jmeter-tools/validacion-'+Date.now());mkdirSync(output,{recursive:true});
const lab=await startLab({boxes:users,online:false});
const run=(file,args)=>new Promise((yes,no)=>{const child=spawn(file,args,{stdio:'inherit',windowsHide:true});child.once('error',no);child.once('exit',code=>code===0?yes():no(Error('Proceso terminó con código '+code)));});
try{
 await run(java,['-jar',resolve(jar),'-n','-t',resolve('tests/jmeter/nexo.jmx'),'-l',join(output,'muestras.jtl'),'-j',join(output,'jmeter.log'),'-e','-o',join(output,'html'),'-Jusers='+users,'-Jloops='+loops,'-Jmode=both','-Jdelay=0','-Jseconds=120','-Jcredentials='+lab.accountsFile]);
 console.log('JMeter completó las solicitudes; comprobando la recuperación HTTPS.');
 const verification=await command('recover',lab.dir);writeFileSync(join(output,'verificacion.json'),JSON.stringify(verification,null,2));
 await run(process.execPath,['scripts/jmeter-results.js',join(output,'muestras.jtl'),join(output,'verificacion.json'),'load',String(users*loops),String(users*loops)]);
 console.log('PLAN_JMETER_VALIDADO '+output);
}catch(e){console.error('Falló la validación:',e);process.exitCode=1;}finally{await lab.close();}
