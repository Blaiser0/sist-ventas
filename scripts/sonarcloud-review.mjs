import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {gitBinary} from '../quality/lib/tools.mjs';
import {sonarProject,isFalsePositive,validateReviewedFinding} from './sonarcloud-review-lib.mjs';

const apply=process.argv[2]==='--apply';
if(!['--apply','--check'].includes(process.argv[2])||process.argv.length!==3)throw Error('Usa --check o --apply');
if(apply&&(process.env.GITHUB_ACTIONS!=='true'||process.env.GITHUB_REF!=='refs/heads/main'||process.env.GITHUB_EVENT_NAME!=='workflow_dispatch'))throw Error('Aplicación permitida solo mediante ejecución manual de main en Actions');
const token=process.env.SONAR_TOKEN;if(!token)throw Error('Falta SONAR_TOKEN; nunca se solicita ni imprime el token');
const review=JSON.parse(readFileSync(new URL('../quality/sonarcloud-reviewed-findings.json',import.meta.url),'utf8'));
if(review.project!==sonarProject||review.branch!=='main'||review.findings.length!==12||new Set(review.findings.map(x=>x.key)).size!==12)throw Error('Manifiesto de revisión inválido');
if(review.findings.some(item=>!Object.hasOwn(review.sourceHashes,item.file)))throw Error('Hallazgo sin hash del archivo revisado');
const commit=execFileSync(gitBinary,['rev-parse','HEAD'],{encoding:'utf8'}).trim();
for(const [file,expected] of Object.entries(review.sourceHashes)){
 const actual=createHash('sha256').update(readFileSync(new URL('../'+file,import.meta.url),'utf8').replaceAll('\r\n','\n')).digest('hex');
 if(actual!==expected)throw Error('El código cambió después de la revisión; revisar de nuevo: '+file);
}
const out=resolve('quality/reports/sonarcloud/review');mkdirSync(out,{recursive:true});
const results={project:sonarProject,branch:'main',commit,apply,date:new Date().toISOString(),findings:[]};
function save(){writeFileSync(join(out,'results.json'),JSON.stringify(results,null,2).replaceAll(token,'[redacted]')+'\n');}
async function api(path,params,post=false){
 const url=new URL('/api/'+path,'https://sonarcloud.io'),body=new URLSearchParams(params);
 if(!post)url.search=body;
 const response=await fetch(url,{method:post?'POST':'GET',headers:{Authorization:`Bearer ${token}`,...(post?{'Content-Type':'application/x-www-form-urlencoded'}:{})},...(post?{body}:{}),redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error(`SonarCloud ${path}: HTTP ${response.status}${response.status===403?' (se requiere Administer Issues para clasificar)':''}`);
 return response.json();
}
async function finding(key){
 const params={componentKeys:sonarProject,branch:'main',issues:key,ps:'1',additionalFields:'comments,transitions'};
 let data=await api('issues/search',params);
 if(!data.issues?.length)data=await api('issues/search',{...params,resolved:'true'});
 return data.issues?.find(x=>x.key===key);
}
try{
 // Prevalidar todo antes de modificar el primer hallazgo. No hay selección por regla o severidad.
 const plan=[];
 for(const item of review.findings){
  const issue=await finding(item.key),state=validateReviewedFinding(item,issue);
  if(state==='open'&&apply){const transitions=issue.transitions||((await api('issues/transitions',{issue:item.key})).transitions||[]);if(!transitions.some(x=>(typeof x==='string'?x:x.key)==='falsepositive'))throw Error('Transición falsepositive no disponible: '+item.key);}
  plan.push({item,issue,state});
 }
 for(const {item,issue,state} of plan){
  const marker='NEXO-SONAR-REVIEW '+review.id+' '+item.key;
  const comment=`${marker}\n\nFalso positivo revisado sobre el código ${commit}.\n\n${item.reason}\n\nComprobación: ${item.evidence}\n\nAlcance: ${item.boundary}\n\nSi cambia esta frontera de confianza, reabrir y reevaluar. No se desactiva la regla ni se excluye el archivo.`;
  const record={key:item.key,file:item.file,rule:item.rule,reason:item.reason,evidence:item.evidence,boundary:item.boundary,before:issue.issueStatus||issue.status,action:state};results.findings.push(record);save();
  if(state!=='fixed_by_code'&&apply){
   if(!issue.comments?.some(x=>(x.markdown||x.htmlText||'').includes(marker)))await api('issues/add_comment',{issue:item.key,text:comment},true);
   const commented=await finding(item.key);
   if(!commented.comments?.some(x=>(x.markdown||x.htmlText||'').includes(marker)))throw Error('No se confirmó la justificación publicada: '+item.key);
   if(state==='open')await api('issues/do_transition',{issue:item.key,transition:'falsepositive'},true);
   const updated=await finding(item.key);validateReviewedFinding(item,updated);
   if(!isFalsePositive(updated))throw Error('No se confirmó el estado False positive: '+item.key);
   record.action=state==='open'?'marked_false_positive':'already_false_positive';record.after=updated.issueStatus||updated.status;record.resolution=updated.resolution;record.commentVerified=true;save();
  }
 }
 console.log(`Revisión individual ${apply?'aplicada':'comprobada sin cambios'}: ${results.findings.length} hallazgos. Evidencia sin credenciales: quality/reports/sonarcloud/review/results.json`);
}catch(error){results.error=error.message;save();throw error;}
