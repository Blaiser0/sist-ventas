import {Worker} from 'node:worker_threads';
import {request} from 'node:http';
import {readFileSync} from 'node:fs';
import {serve,json} from './http.js';

const assets={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/users.js':['users.js','text/javascript'],'/inventory.js':['inventory.js','text/javascript'],'/cashier.js':['cashier.js','text/javascript'],'/checkout.js':['checkout.js','text/javascript'],'/receipt-fields.js':['receipt-fields.js','text/javascript'],'/style.css':['style.css','text/css'],'/cashier.css':['cashier.css','text/css']};
export async function startAsyncBox(options={}){
  const {port=3100,...businessOptions}=options;
  // Los flags del ejecutable/runner pueden no ser válidos para un Worker.
  const worker=new Worker(new URL('./box-worker.js',import.meta.url),{workerData:businessOptions,execArgv:[]});
  let workerPort,server,closing=false;
  const ready=new Promise((resolve,reject)=>{
    worker.on('message',message=>{if(message.type==='ready'){workerPort=message.port;resolve();}});
    worker.once('error',reject);worker.once('exit',code=>reject(Error(`El proceso de datos terminó antes de iniciar (${code})`)));
  });
  try{await ready;}catch(e){await worker.terminate();throw e;}
  worker.on('error',error=>{console.error('Error en datos de caja:',error.message);server?.close();});
  worker.on('exit',()=>{if(!closing)server?.close();});
  server=serve(async(req,res)=>{
    const hostname=(req.headers.host||'').split(':')[0];
    if(!['127.0.0.1','localhost'].includes(hostname))return json(res,403,{error:'Host no autorizado'});
    const publicPort=server.address().port;
    if(req.headers.origin&&!['http://127.0.0.1:'+publicPort,'http://localhost:'+publicPort].includes(req.headers.origin))return json(res,403,{error:'Origen no autorizado'});
    const path=new URL(req.url,'http://localhost').pathname;
    if(path==='/health-local')return json(res,200,{ok:!closing,storage:'worker-thread',database:'SQLite cifrado',centralRequired:false});
    if(!path.startsWith('/api/')){
      const asset=assets[path];if(!asset)return json(res,404,{error:'No encontrado'});
      res.writeHead(200,{'Content-Type':asset[1]+'; charset=utf-8','Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",'X-Content-Type-Options':'nosniff'});
      return res.end(readFileSync(new URL('../public/'+asset[0],import.meta.url)));
    }
    // Proxy asíncrono de loopback: no reimplementa autorizaciones ni el dominio.
    // El worker conserva la respuesta solo después del commit; los reintentos
    // siguen usando el requestId persistente del navegador.
    await new Promise(resolve=>{
      const headers={...req.headers,host:`127.0.0.1:${workerPort}`};
      if(headers.origin)headers.origin=`http://127.0.0.1:${workerPort}`;
      const upstream=request({host:'127.0.0.1',port:workerPort,path:req.url,method:req.method,headers},response=>{
        res.writeHead(response.statusCode,response.headers);response.pipe(res);response.once('end',resolve);response.once('error',()=>{res.destroy();resolve();});
      });
      upstream.once('error',()=>{if(!res.headersSent)json(res,503,{error:'No se obtuvo respuesta de la caja. Recupera el cobro pendiente antes de iniciar otro.'});else res.destroy();resolve();});
      req.once('aborted',()=>upstream.destroy());res.once('close',()=>{if(!res.writableFinished)upstream.destroy();resolve();});req.pipe(upstream);
    });
  },port);
  let shutdown;
  function close(){
    if(shutdown)return shutdown;
    closing=true;shutdown=new Promise(resolve=>{
      server.close(()=>{
        const timer=setTimeout(()=>worker.terminate(),10000);timer.unref();
        worker.once('exit',()=>{clearTimeout(timer);resolve();});worker.postMessage({type:'shutdown'});
      });
    });return shutdown;
  }
  await new Promise((resolve,reject)=>{server.once('error',reject);if(server.listening)resolve();else server.once('listening',resolve);}).catch(async e=>{await worker.terminate();throw e;});
  return {server,worker,close};
}
