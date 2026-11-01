import { createServer } from 'node:http';
import {createServer as createSecureServer} from 'node:https';
export function json(res,status,value) { res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}); res.end(JSON.stringify(value)); }
export async function body(req) { let text=''; for await(const chunk of req) { text+=chunk; if(text.length>1000000) throw Error('Solicitud demasiado grande'); } return JSON.parse(text||'{}'); }
export function serve(handler,port,tls,host='127.0.0.1') { const listener=async(req,res)=>{try{await handler(req,res);}catch(e){if(!res.headersSent) json(res,400,{error:e.message});else res.end();}};const server=tls?createSecureServer({minVersion:'TLSv1.2',...tls},listener):createServer(listener); server.listen(port,host); return server; }
export function remoteAllowed(url) { const u=new URL(url); if(u.protocol!=='https:' && !(u.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(u.hostname))) throw Error('El servidor remoto requiere HTTPS'); return u; }
