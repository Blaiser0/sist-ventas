import {parentPort,workerData} from 'node:worker_threads';
import {localServer} from './local.js';

// Este hilo es dueño de las consultas SQLite, transacciones, sesiones y motor.
// No se comparte ninguna conexión SQLite ni objeto de sesión con el gateway.
const box=localServer({...workerData,port:0});
box.server.once('listening',()=>parentPort.postMessage({type:'ready',port:box.server.address().port}));
parentPort.on('message',async message=>{
  if(message.type!=='shutdown')return;
  box.engine.stop();
  await new Promise(resolve=>box.server.close(resolve));
  while(box.engine.state.running)await new Promise(resolve=>setTimeout(resolve,20));
  await box.engine.agent?.close();box.db.close();parentPort.postMessage({type:'closed'});parentPort.close();
});
