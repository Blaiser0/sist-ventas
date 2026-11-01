import {readFile} from 'node:fs/promises';
export async function loadMetrics(){
  const names=['evidencia-tests.json','evidencia-correcciones-rnf.json','evidencia-cifrado-tls.json','evidencia-cadena.json','evidencia-red-cadena.json','evidencia-arquitectura-asincrona.json','evidencia-usuarios-compartidos.json','evidencia-gestion-usuarios.json','evidencia-comprobantes.json'];
  const results=await Promise.all(names.map(async name=>{try{return JSON.parse(await readFile(new URL('../docs/'+name,import.meta.url),'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}}));
  const [base,corrections,security,chain,network,asyncArchitecture,sharedUsers,userManagement,receipts]=results,metrics=base||{tests:[]};
  metrics.tests=[...(base?.tests||[]),...(corrections?.tests||[]),...(security?.tests||[]),...(sharedUsers?.tests||[]),...(userManagement?.tests||[]),...(receipts?.tests||[])];
  Object.assign(metrics,{corrections,security,chain,network,asyncArchitecture,sharedUsers,userManagement,receipts});
  for(const [name,value] of [['Diez cajas y dos sucursales: ventas offline y recuperación HTTPS',chain],['Central de red con TLS y aislamiento de identidad',network],['RNF-03: gateway asíncrono y SQLite en worker',asyncArchitecture]])if(value)metrics.tests.push({name,status:value.status});
  return metrics;
}
