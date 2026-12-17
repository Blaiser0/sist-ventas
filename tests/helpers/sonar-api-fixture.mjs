// Doble HTTP exclusivo de las pruebas del CLI: nunca abre conexiones de red.
import fs from 'node:fs';
import childProcess from 'node:child_process';
import {syncBuiltinESMExports} from 'node:module';
import {mock} from 'node:test';
import assert from 'node:assert/strict';
const scenario=process.env.NEXO_CLI_SCENARIO,token=process.env.SONAR_TOKEN;
const manifest=JSON.parse(fs.readFileSync(new URL('../../quality/sonarcloud-reviewed-findings.json',import.meta.url),'utf8'));
const calls=[],issues=new Map(manifest.findings.map(item=>[item.key,{key:item.key,rule:item.rule,component:manifest.project+':'+item.file,type:'VULNERABILITY',status:'OPEN',issueStatus:'OPEN',comments:[],transitions:['confirm','falsepositive'],author:'private-author'}]));
for(const issue of issues.values()){
 if(scenario==='already-reviewed'){issue.resolution='FALSE-POSITIVE';issue.issueStatus='FALSE_POSITIVE';issue.comments=[{markdown:'NEXO-SONAR-REVIEW '+manifest.id+' '+issue.key}];}
 if(scenario==='fixed'){issue.resolution='FIXED';issue.issueStatus='FIXED';}
 if(scenario==='fallback-transitions')delete issue.transitions;
}
if(scenario==='mismatch')issues.get(manifest.findings.at(-1).key).component='different-project:src/file.js';
mock.method(childProcess,'execFileSync',()=> 'd'.repeat(40)+'\n');
if(scenario==='changed-source'){
 const read=fs.readFileSync;mock.method(fs,'readFileSync',(file,...args)=>{const value=read(file,...args);return String(file).replaceAll('\\','/').endsWith('/quality/gate.mjs')&&typeof value==='string'?value+'\n// simulated source change\n':value;});
}
syncBuiltinESMExports();
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
mock.method(globalThis,'fetch',async(value,options)=>{
 const url=new URL(value),post=options.method==='POST',params=post?new URLSearchParams(options.body):url.searchParams;
 assert.equal(url.origin,'https://sonarcloud.io');assert.equal(options.headers.Authorization,'Bearer '+token);assert.equal(options.redirect,'error');
 calls.push({path:url.pathname,method:post?'POST':'GET',issue:params.get('issue')||params.get('issues')});
 if(scenario==='http403')return response({},403);
 if(url.pathname==='/api/issues/search'){
  const key=params.get('issues');if(key){assert.equal(params.get('branch'),'main');return response({issues:[structuredClone(issues.get(key))].filter(Boolean)});}
  const page=Number(params.get('p')),items=[...issues.values()];return response({issues:scenario==='pagination-limit'?items.slice(0,1):items.slice((page-1)*6,page*6),paging:{total:scenario==='pagination-limit'?100000:items.length}});
 }
 if(url.pathname==='/api/issues/transitions')return response({transitions:[{key:'falsepositive'}]});
 if(url.pathname==='/api/issues/add_comment'){const issue=issues.get(params.get('issue'));if(scenario!=='missing-comment')issue.comments.push({markdown:params.get('text')});return response({issue});}
 if(url.pathname==='/api/issues/do_transition'){
  assert.equal(params.get('transition'),'falsepositive');if(scenario==='transition-forbidden')return response({},403);
  const issue=issues.get(params.get('issue'));if(scenario!=='unchanged-transition'){issue.resolution='FALSE-POSITIVE';issue.issueStatus='FALSE_POSITIVE';issue.status='RESOLVED';}return response({issue});
 }
 if(url.pathname==='/api/measures/component')return response({component:{key:manifest.project,measures:[{metric:'coverage',value:'87.5'}]},redactionCheck:token});
 if(url.pathname==='/api/measures/component_tree'){const page=Number(params.get('p'));return response({components:page===1?[{path:'src/domain.js',qualifier:'FIL',measures:[]}]:[{path:'src/db.js',qualifier:'FIL',measures:[]}],paging:{total:2}});}
 if(url.pathname==='/api/qualitygates/project_status')return response({projectStatus:{status:'OK',conditions:[]}});
 if(url.pathname==='/api/project_analyses/search')return response({analyses:[{key:'synthetic-analysis',revision:'d'.repeat(40)}]});
 throw Error('Ruta no simulada: '+url.pathname);
});
process.on('exit',()=>fs.writeFileSync('mock-api-requests.json',JSON.stringify(calls)));
