// El comando de revisión ejecuta ahora las regresiones de los hallazgos.
import {spawnSync} from 'node:child_process';
const result=spawnSync(process.execPath,['--test','tests/rnf-regressions.test.js'],{stdio:'inherit',windowsHide:true});
process.exitCode=result.status??1;
