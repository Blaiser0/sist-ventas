export const sonarProject='Blaiser0_sist-ventas';
export function isFalsePositive(issue){return issue.issueStatus==='FALSE_POSITIVE'||issue.resolution==='FALSE-POSITIVE';}
export function isFixed(issue){return issue.issueStatus==='FIXED'||issue.resolution==='FIXED';}
export function validateReviewedFinding(review,issue){
 if(!issue||review.key!==issue.key||review.rule!==issue.rule||issue.component!==sonarProject+':'+review.file||issue.type!=='VULNERABILITY')throw Error('El hallazgo no coincide con la revisión individual: '+review.key);
 if(typeof review.reason!=='string'||review.reason.length<100)throw Error('Falta justificación individual: '+review.key);
 return isFalsePositive(issue)?'already_false_positive':isFixed(issue)?'fixed_by_code':'open';
}
