import {updateCentralIp,updateBoxCentral} from '../src/network-config.js';
const arg=name=>{const i=process.argv.indexOf(name);return i<0?undefined:process.argv[i+1];};
try{
 if(process.argv[2]==='central'){const result=updateCentralIp({ip:arg('--ip')});console.log('Central actualizada: '+result.url+'\nPanel: '+result.panel+'\nPerfiles actualizados aquí: '+result.profiles+'\nPaquetes de instalación actualizados: '+result.bundles+'\nSe conservaron CA, claves, bases y usuarios. Reinicia la central para cargar el certificado.\nRespaldo: '+result.backup);}
 else if(process.argv[2]==='caja'){const result=updateBoxCentral({url:arg('--url'),device:arg('--device')});console.log('Caja: '+result.device+'\nCentral: '+result.url+'\nReinicia esta caja con su mismo archivo --config. Se conservaron los demás campos.');}
 else throw Error('Usa central --ip NUEVA_IP o caja --device IDENTIFICADOR --url https://IP:4100');
}catch(error){console.error(error.message);process.exitCode=1;}
