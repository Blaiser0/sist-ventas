import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const token='synthetic-test-token';
function run(script,arg,scenario='ok',overrides={}){
 const cwd=mkdtempSync(join(tmpdir(),'nexo-cli-coverage-'));
 const result=spawnSync(process.execPath,['--import',pathToFileURL(resolve('tests/helpers/sonar-api-fixture.mjs')).href,resolve('scripts/'+script),arg],{cwd,env:{...process.env,SONAR_TOKEN:token,NEXO_CLI_SCENARIO:scenario,GITHUB_ACTIONS:'true',GITHUB_REF:'refs/heads/main',GITHUB_EVENT_NAME:'workflow_dispatch',GITHUB_REPOSITORY:'fixture/project',GITHUB_RUN_ID:'fixture',...overrides},encoding:'utf8',windowsHide:true,timeout:20000});
 assert.equal(result.signal,null,result.stderr);assert.ok(existsSync(join(cwd,'mock-api-requests.json')),result.stderr);const calls=JSON.parse(readFileSync(join(cwd,'mock-api-requests.json'),'utf8'));
 return {...result,cwd,calls,load:file=>JSON.parse(readFileSync(join(cwd,'quality/reports/sonarcloud',file),'utf8'))};
}
test('Exportador CLI con API simulada: pagina hallazgos y archivos, conserva identidad y elimina datos privados',()=>{
 const r=run('sonarcloud-evidence.mjs','after');assert.equal(r.status,0,r.stderr);
 const issues=r.load('after/issues.json');assert.equal(issues.length,12);assert.ok(issues.every(i=>!Object.hasOwn(i,'author')));
 assert.equal(r.load('after/coverage-files.json').length,2);assert.equal(r.load('after/snapshot.json').project,'Blaiser0_sist-ventas');
 const measures=readFileSync(join(r.cwd,'quality/reports/sonarcloud/after/measures.json'),'utf8');assert.ok(!measures.includes(token));assert.match(measures,/\[redacted\]/);
 assert.equal(r.calls.filter(c=>c.path==='/api/measures/component_tree').length,2);
 const before=run('sonarcloud-evidence.mjs','before');assert.equal(before.status,0,before.stderr);assert.equal(before.load('before/snapshot.json').branch,'main');
});
test('Exportador CLI: un fallo de permisos o paginación excesiva no se presenta como evidencia válida',()=>{
 for(const scenario of ['http403','pagination-limit']){const r=run('sonarcloud-evidence.mjs','after',scenario);assert.equal(r.status,1);assert.equal(existsSync(join(r.cwd,'quality/reports/sonarcloud/after/snapshot.json')),false);assert.ok(!r.stderr.includes(token));}
});
test('Revisión CLI: check consulta sin publicar comentarios ni cambiar estados',()=>{
 const r=run('sonarcloud-review.mjs','--check');assert.equal(r.status,0,r.stderr);assert.equal(r.calls.filter(c=>c.method==='POST').length,0);assert.equal(r.load('review/results.json').findings.length,12);
});
test('Revisión CLI: aplica las doce identidades y confirma comentarios y estados con respuestas simuladas',()=>{
 const r=run('sonarcloud-review.mjs','--apply','fallback-transitions');assert.equal(r.status,0,r.stderr);
 const report=r.load('review/results.json');assert.equal(report.findings.length,12);assert.ok(report.findings.every(i=>i.action==='marked_false_positive'&&i.commentVerified));
 assert.equal(r.calls.filter(c=>c.path==='/api/issues/add_comment').length,12);assert.equal(r.calls.filter(c=>c.path==='/api/issues/do_transition').length,12);assert.equal(r.calls.filter(c=>c.path==='/api/issues/transitions').length,12);
});
test('Revisión CLI: una ejecución repetida y los avisos corregidos no producen nuevas transiciones',()=>{
 for(const scenario of ['already-reviewed','fixed']){const r=run('sonarcloud-review.mjs','--apply',scenario);assert.equal(r.status,0,r.stderr);assert.equal(r.calls.filter(c=>c.method==='POST').length,0);assert.ok(r.load('review/results.json').findings.every(i=>i.action===(scenario==='fixed'?'fixed_by_code':'already_false_positive')));}
});
test('Revisión CLI: valida toda la lista y los hashes antes de modificar el primer aviso',()=>{
 for(const scenario of ['mismatch','changed-source']){const r=run('sonarcloud-review.mjs','--apply',scenario);assert.equal(r.status,1);assert.equal(r.calls.filter(c=>c.method==='POST').length,0);}
});
test('Revisión CLI: no acepta un comentario ausente, un estado sin cambiar o permisos insuficientes',()=>{
 for(const scenario of ['missing-comment','unchanged-transition','transition-forbidden']){const r=run('sonarcloud-review.mjs','--apply',scenario);assert.equal(r.status,1);assert.ok(r.load('review/results.json').error);assert.ok(!r.load('review/results.json').findings.some(i=>i.commentVerified));if(scenario==='missing-comment')assert.equal(r.calls.filter(c=>c.path==='/api/issues/do_transition').length,0);if(scenario==='transition-forbidden')assert.match(r.stderr,/Administer Issues/);}
});
test('Revisión CLI: rechaza aplicación fuera de main, sin token o con argumentos no admitidos',()=>{
 for(const [arg,env] of [['--apply',{GITHUB_REF:'refs/heads/other'}],['--apply',{GITHUB_ACTIONS:'false'}],['--check',{SONAR_TOKEN:''}],['--unknown',{}]]){const r=run('sonarcloud-review.mjs',arg,'ok',env);assert.equal(r.status,1);assert.equal(r.calls.length,0);}
});
