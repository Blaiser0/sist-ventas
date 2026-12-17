import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {gitBinary} from '../quality/lib/tools.mjs';

// Se ejecuta en Actions. El token no se escribe ni se imprime.
const token=process.env.SONAR_TOKEN;
if(!token)throw new Error('Falta SONAR_TOKEN para consultar la evidencia de SonarCloud');
const host='https://sonarcloud.io',project='Blaiser0_sist-ventas',branch='main';
const phase=process.argv[2]||'after';
if(!['before','after'].includes(phase))throw new Error('Fase inválida: usa before o after; no se aceptan rutas de salida');
const dir=phase==='before'?resolve('quality/reports/sonarcloud/before'):resolve('quality/reports/sonarcloud/after');
mkdirSync(dir,{recursive:true});
async function api(path,params){
  const url=new URL('/api/'+path,host);
  for(const [key,value] of Object.entries(params))url.searchParams.set(key,String(value));
  const response=await fetch(url,{headers:{Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(45000),redirect:'error'});
  if(!response.ok)throw new Error(`SonarCloud ${path}: HTTP ${response.status}`);
  return response.json();
}
function save(name,value){
  const text=JSON.stringify(value,null,2).replaceAll(token,'[redacted]');
  writeFileSync(join(dir,name),text+'\n');
}
const issues=[];
for(let page=1;;page++){
  const result=await api('issues/search',{componentKeys:project,branch,resolved:false,ps:500,p:page});
  if(!Array.isArray(result.issues))throw new Error('Respuesta de issues invalida');
  issues.push(...result.issues.map(x=>({key:x.key,rule:x.rule,type:x.type,severity:x.severity,impacts:x.impacts,status:x.status,component:x.component,line:x.line,textRange:x.textRange,message:x.message,creationDate:x.creationDate,updateDate:x.updateDate})));
  if(issues.length>=(result.paging?.total??result.total??issues.length)||result.issues.length===0)break;
  if(page>=20)throw new Error('Respuesta paginada excede el limite previsto');
}
const [measures,gate,analyses]=await Promise.all([
  api('measures/component',{component:project,branch,metricKeys:'bugs,vulnerabilities,code_smells,security_rating,reliability_rating,coverage,new_coverage,lines_to_cover,uncovered_lines,conditions_to_cover,uncovered_conditions,new_lines_to_cover,new_uncovered_lines,new_conditions_to_cover,new_uncovered_conditions,duplicated_lines_density,ncloc,alert_status'}),
  api('qualitygates/project_status',{projectKey:project,branch}),
  api('project_analyses/search',{project,branch,ps:100}),
]);
save('issues.json',issues);save('measures.json',measures);save('quality-gate.json',gate);save('analyses.json',analyses);
const coverageFiles=[];
for(let page=1;;page++){
 const result=await api('measures/component_tree',{component:project,branch,qualifiers:'FIL',metricKeys:'coverage,lines_to_cover,uncovered_lines,conditions_to_cover,uncovered_conditions,new_coverage,new_lines_to_cover,new_uncovered_lines,new_conditions_to_cover,new_uncovered_conditions',ps:500,p:page});
 coverageFiles.push(...(result.components||[]).map(x=>({path:x.path,qualifier:x.qualifier,measures:x.measures})));
 if(coverageFiles.length>=(result.paging?.total??coverageFiles.length)||!result.components?.length)break;
 if(page>=20)throw Error('Demasiados archivos de cobertura');
}
save('coverage-files.json',coverageFiles);
save('snapshot.json',{project,branch,date:new Date().toISOString(),exportCommit:execFileSync(gitBinary,['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runUrl:`https://github.com/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,issueCount:issues.length,latestAnalysis:analyses.analyses?.[0]});
console.log(`Evidencia de ${project}, rama ${branch}: ${issues.length} hallazgos abiertos. No se exportan credenciales ni codigo fuente.`);
