import {readFileSync,existsSync} from 'node:fs';
import {Agent} from 'undici';
export function centralTls(config={}){const cert=process.env.POS_TLS_CERT||config.certPath||'data/tls/central.crt',key=process.env.POS_TLS_KEY||config.keyPath||'data/tls/central.key';if(!existsSync(cert)||!existsSync(key))throw Error('Falta certificado TLS. Ejecuta npm run secure:setup');return {cert:readFileSync(cert),key:readFileSync(key)};}
export function trustedAgent(path=process.env.POS_TLS_CA||'data/tls/ca.crt'){return existsSync(path)?new Agent({connect:{ca:readFileSync(path),rejectUnauthorized:true}}):undefined;}
