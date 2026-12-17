import {existsSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';

// Ejecutables del sistema/Node instalado; nunca se resuelven desde el PATH del proyecto.
export const gitBinary=process.platform==='win32'?join(process.env.ProgramFiles||'C:\\Program Files','Git','cmd','git.exe'):'/usr/bin/git';
export const dockerBinary='/usr/bin/docker';
export function npmCli(){
 const base=dirname(process.execPath);
 const candidates=[join(base,'node_modules','npm','bin','npm-cli.js'),resolve(base,'..','lib','node_modules','npm','bin','npm-cli.js')];
 const path=candidates.find(candidate=>existsSync(candidate));
 if(!path)throw Error('No se encontró npm junto a la instalación de Node; reinstala Node con npm');
 return path;
}
