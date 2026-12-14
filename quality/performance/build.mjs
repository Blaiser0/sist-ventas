import {mkdirSync,writeFileSync} from 'node:fs';
const s=(n,v)=>`<stringProp name="${n}">${v}</stringProp>`;
const b=(n,v)=>`<boolProp name="${n}">${v}</boolProp>`;
const gui={ThreadGroup:'ThreadGroupGui',HTTPSamplerProxy:'HttpTestSampleGui',ResponseAssertion:'AssertionGui',OnceOnlyController:'OnceOnlyControllerGui',HeaderManager:'HeaderPanel',CookieManager:'CookiePanel',ConstantTimer:'ConstantTimerGui'};
const node=(tag,name,props='',children='')=>`<${tag} guiclass="${gui[tag]||'TestBeanGUI'}" testclass="${tag}" testname="${name}" enabled="true">${props}</${tag}><hashTree>${children}</hashTree>`;
function sample(name,path,method='GET',body=''){
 const saleEvidence=method==='POST'&&name.includes('VENTA')?node('JSR223PostProcessor','Validar UUID real de venta',s('scriptLanguage','groovy')+s('cacheKey','true')+s('script',"try { def data = new groovy.json.JsonSlurper().parseText(prev.getResponseDataAsString()); def id = java.util.UUID.fromString(data.id.toString()).toString(); prev.setResponseMessage('SALE_UUID:' + id); } catch (Exception e) { prev.setSuccessful(false); prev.setResponseMessage('SALE_UUID_INVALID'); }")):'';
 const args=body?`<elementProp name="HTTPsampler.Arguments" elementType="Arguments"><collectionProp name="Arguments.arguments"><elementProp name="" elementType="HTTPArgument">${b('HTTPArgument.always_encode',false)}${s('Argument.value',body)}${s('Argument.metadata','=')}</elementProp></collectionProp></elementProp>`:'';
 return node('HTTPSamplerProxy',name,args+s('HTTPSampler.domain','127.0.0.1')+s('HTTPSampler.port','${__P(port)}')+s('HTTPSampler.protocol','http')+s('HTTPSampler.path',path)+s('HTTPSampler.method',method)+b('HTTPSampler.use_keepalive',true)+s('HTTPSampler.connect_timeout','5000')+s('HTTPSampler.response_timeout','10000')+b('HTTPSampler.postBodyRaw',!!body),saleEvidence+node('ResponseAssertion','Contrato HTTP',`<collectionProp name="Asserion.test_strings">${s('0',method==='POST'&&name.includes('VENTA')?'201':'200')}</collectionProp>`+s('Assertion.test_field','Assertion.response_code')+s('Assertion.test_type','8')));
}
const cookie=node('CookieManager','Sesión por usuario','<collectionProp name="CookieManager.cookies"/>'+b('CookieManager.clearEachIteration',false));
const csv=node('CSVDataSet','Cuentas sintéticas',s('filename','${__P(accounts)}')+s('fileEncoding','UTF-8')+s('variableNames','username,password')+s('delimiter',',')+b('ignoreFirstLine',true)+b('recycle',true)+b('stopThread',false)+s('shareMode','shareMode.all'));
const headers=node('HeaderManager','JSON','<collectionProp name="HeaderManager.headers"><elementProp name="Content-Type" elementType="Header">'+s('Header.name','Content-Type')+s('Header.value','application/json')+'</elementProp></collectionProp>');
function group({name,users,duration,delay=0,ramp=1,sale=false,warm=false}){
 const login=sample('LOGIN','/api/login','POST','{&quot;username&quot;:&quot;${username}&quot;,&quot;password&quot;:&quot;${password}&quot;}');
 const ops=sale?sample((warm?'WARM_':'')+'VENTA','/api/sales','POST','{&quot;requestId&quot;:&quot;${__UUID()}&quot;,&quot;items&quot;:[{&quot;productId&quot;:&quot;775000001&quot;,&quot;quantity&quot;:1}],&quot;cash&quot;:1000}'):sample((warm?'WARM_':'')+'ESTADO','/api/state')+sample((warm?'WARM_':'')+'PRODUCTO','/api/products/lookup?code=775000001');
 const loop=`<elementProp name="ThreadGroup.main_controller" elementType="LoopController">${b('LoopController.continue_forever',false)}${s('LoopController.loops','-1')}</elementProp>`;
 return node('ThreadGroup',name,loop+s('ThreadGroup.num_threads',users)+s('ThreadGroup.ramp_time',ramp)+s('ThreadGroup.on_sample_error','stopthread')+b('ThreadGroup.scheduler',true)+s('ThreadGroup.duration',duration)+s('ThreadGroup.delay',delay),csv+cookie+headers+node('OnceOnlyController','Autenticar una vez','',login)+node('ConstantTimer','Pausa realista',s('ConstantTimer.delay','100'))+ops);
}
mkdirSync('quality/performance',{recursive:true});
for(const id of ['REN-01','REN-02','REN-03','REN-04','REN-05']){
 const sale=id==='REN-05',warm=20;
 let groups=group({name:'Calentamiento excluido',users:'${__P(users,10)}',duration:warm,warm:true,sale});
 if(id==='REN-03')groups+=group({name:'BASE_5',users:5,duration:90,delay:warm})+group({name:'PICO_25',users:25,duration:30,ramp:10,delay:warm+20});
 else groups+=group({name:id,users:'${__P(users,10)}',duration:'${__P(duration,120)}',delay:warm,sale});
 const xml='<?xml version="1.0" encoding="UTF-8"?><jmeterTestPlan version="1.2" properties="5.0" jmeter="5.6.3"><hashTree><TestPlan guiclass="TestPlanGui" testclass="TestPlan" testname="'+id+' evaluación independiente" enabled="true">'+b('TestPlan.serialize_threadgroups',false)+b('TestPlan.functional_mode',false)+'</TestPlan><hashTree>'+groups+'</hashTree></hashTree></jmeterTestPlan>';
 writeFileSync(`quality/performance/${id}.jmx`,xml);
}
