import {lstatSync,realpathSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve} from 'node:path';

export function labReadyFile(input){
 if(typeof input!=='string'||!input)throw Error('Indica archivo temporal de disponibilidad');
 const supplied=resolve(input),parent=dirname(supplied);
 if(basename(supplied)!=='ready.json'||!/^quality-perf-[a-z0-9]+$/i.test(basename(parent)))throw Error('Archivo de disponibilidad fuera del laboratorio temporal');
 if(lstatSync(parent).isSymbolicLink()||dirname(realpathSync(parent))!==realpathSync(tmpdir()))throw Error('La carpeta de disponibilidad debe ser temporal y no un enlace');
 return join(realpathSync(parent),'ready.json');
}
