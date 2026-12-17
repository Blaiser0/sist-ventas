import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';

test('La recuperación no exige búsquedas; conserva los controles de errores, ventas y stock',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexo-evaluador-'));
 try{
  const jtl=join(dir,'muestras.jtl'),file=join(dir,'verificacion.json');
  const rows=Array.from({length:100},(_,i)=>`${i*100},17,COBRAR,true`);
  const base={online:true,localSales:100,centralSales:100,pending:0,missing:0,unexpected:0,localDuplicates:0,stockCorrect:true,passed:true,elapsedMs:4916.24};
  function run(type='recovery',changes={},samples=rows){
   writeFileSync(jtl,'timeStamp,elapsed,label,success\n'+samples.join('\n')+'\n');
   writeFileSync(file,JSON.stringify({...base,...changes}));
   const child=spawnSync(process.execPath,[resolve('scripts/jmeter-results.js'),jtl,file,type,'0','100'],{encoding:'utf8'});
   assert.equal(child.error,undefined);
   return {code:child.status,...JSON.parse(readFileSync(join(dir,'verificacion.resumen.json'),'utf8'))};
  }
  const recovered=run();assert.equal(recovered.code,0);assert.equal(recovered.aprobado,true);assert.equal(recovered.busqueda.cantidad,0);
  assert.equal(run('load').aprobado,false);
  for(const change of [{passed:false},{missing:1},{stockCorrect:false},{pending:1},{centralSales:99},{localDuplicates:1}])assert.equal(run('recovery',change).aprobado,false);
  assert.equal(run('recovery',{},[...rows.slice(1),'0,17,COBRAR,false']).aprobado,false);
  assert.equal(run('recovery',{},[...rows.slice(1),'0,3001,COBRAR,true']).aprobado,false);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
