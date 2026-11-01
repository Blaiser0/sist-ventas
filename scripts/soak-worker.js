import {localServer} from '../src/local.js';
// Nunca envía estas ventas de ensayo a la central de demostración.
const {server}=localServer({path:process.env.POS_SOAK_DB||'data/soak.sqlite',port:3118,key:'soak-only-secret-not-production',sync:false});
server.once('listening',()=>console.log('SOAK_READY'));
