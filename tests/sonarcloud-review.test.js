import test from 'node:test';
import assert from 'node:assert/strict';
import {sonarProject,validateReviewedFinding} from '../scripts/sonarcloud-review-lib.mjs';
const reviewed={key:'reviewed-issue',rule:'javascript:S2068',file:'src/shared-users.js',reason:'Esta consulta SQL utiliza marcadores de posición y enlaza un hash de contraseña como parámetro; no incorpora una contraseña literal ni concatena datos del cliente.'};
const issue={key:reviewed.key,rule:reviewed.rule,component:sonarProject+':'+reviewed.file,type:'VULNERABILITY',status:'OPEN'};
test('Revisión SonarCloud: rechaza otro proyecto, regla, archivo o hallazgo',()=>{
 assert.equal(validateReviewedFinding(reviewed,issue),'open');
 for(const change of [{key:'other'},{rule:'javascript:other'},{component:'other:'+reviewed.file},{component:sonarProject+':src/other.js'},{type:'BUG'}])assert.throws(()=>validateReviewedFinding(reviewed,{...issue,...change}));
 assert.throws(()=>validateReviewedFinding({...reviewed,reason:''},issue));
});
test('Revisión SonarCloud: distingue una corrección real de un falso positivo ya revisado',()=>{
 assert.equal(validateReviewedFinding(reviewed,{...issue,status:'RESOLVED',resolution:'FIXED'}),'fixed_by_code');
 assert.equal(validateReviewedFinding(reviewed,{...issue,issueStatus:'FALSE_POSITIVE'}),'already_false_positive');
 assert.equal(validateReviewedFinding(reviewed,{...issue,status:'RESOLVED',resolution:'FALSE-POSITIVE'}),'already_false_positive');
});
