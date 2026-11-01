import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
const devices=['lima-norte','arequipa'].flatMap(branch=>Array.from({length:5},(_,i)=>`${branch}-caja-${String(i+1).padStart(2,'0')}`));
for(const id of devices)if(!existsSync(`config/cajas/${id}.json`))throw Error('Falta preparar la demostración. Consulta docs/Cadena_Multicaja.md');
const children=devices.map(id=>{const child=spawn(process.execPath,['src/local.js','--config',`config/cajas/${id}.json`],{stdio:'inherit',windowsHide:true});child.on('error',e=>console.error(id,e.message));child.on('exit',code=>{if(code)console.error(`Caja ${id} terminó con código ${code}`);});return child;});
console.log('Diez cajas de demostración. Lima Norte: 3201–3205 · Arequipa: 3206–3210. Central se inicia aparte. Ctrl+C cierra estas cajas.');
process.on('SIGINT',()=>{for(const child of children)child.kill();process.exit(0);});
