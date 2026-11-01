import {importBox} from '../src/deployment.js';
if(!process.argv[2])throw Error('Uso: npm run box:import -- ruta-del-paquete.bundle.json');
console.log(importBox(process.argv[2]));
