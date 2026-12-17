import {test} from 'node:test';
import assert from 'node:assert/strict';
import {businessSummary} from '../public/admin/presentation.js';
import {openDb,sign} from '../src/db.js';
import {centralSummary} from '../src/central-summary.js';
import {captureInventory,receiveInventory} from '../src/inventory.js';
import {provisionRegister} from '../src/topology.js';

test('Panel comercial: excluye demostración de listas y totales sin modificar los registros originales',()=>{
 const source={branches:[{id:'lima',name:'Lima · San Miguel'},{id:'lima-norte',name:'Lima Norte'},{id:'arequipa',name:'Arequipa'},{id:'sucursal-red',name:'Sucursal red'}],registers:[{id:'caja-01',branch_id:'lima',name:'caja-01'},{id:'arequipa-caja-01',branch_id:'arequipa',name:'arequipa-caja-01'},{id:'sucursal-red-caja-01',branch_id:'sucursal-red',name:'sucursal-red-caja-01'},{id:'sucursal-red-caja-02',branch_id:'sucursal-red',name:'sucursal-red-caja-02'}],sales:[{id:'demo1',branch:'lima',total:90000},{id:'demo2',branch:'arequipa',total:50000},{id:'real1',branch:'sucursal-red',total:1200},{id:'real2',branch:'sucursal-red',total:1800}],totals:{count:4,total:143000},byBranch:[]};
 const original=structuredClone(source),result=businessSummary(source);
 assert.deepEqual(source,original);assert.deepEqual(result.branches,[{id:'sucursal-red',name:'Tienda principal'}]);
 assert.deepEqual(result.registers.map(r=>r.name),['Caja 1','Caja 2']);assert.deepEqual(result.sales.map(s=>s.id),['real1','real2']);
 assert.deepEqual(result.totals,{count:2,total:3000,average:1500});assert.deepEqual(result.byBranch,[{branch:'sucursal-red',count:2,total:3000}]);
 assert.equal(result.registers[0].id,'sucursal-red-caja-01');
});
test('Panel comercial: conserva tiendas configuradas y nombres propios, y maneja una instalación sin ventas',()=>{
 const result=businessSummary({branches:[{id:'tienda-sur',name:'Tienda El Sol'}],registers:[{id:'tienda-sur-caja-01',name:'Caja de entrada',branch_id:'tienda-sur'}],sales:[],byBranch:[],totals:{}});
 assert.equal(result.branches[0].name,'Tienda El Sol');assert.equal(result.registers[0].name,'Caja de entrada');assert.deepEqual(result.totals,{count:0,total:0,average:0});
});

test('Caja identificada por cajero: Renzo y demás nombres abreviados, conservando identidad y filtros',()=>{
 const db=openDb(':memory:'),key='cashier-label-test';try{
  provisionRegister(db,{device:'sucursal-red-caja-02',branch:'sucursal-red',branchName:'Sucursal red'});
  const payload={...captureInventory(db,'sucursal-red-caja-02',{advance:true}),lastCashier:{id:'renzo-test',username:'renzo',name:'Renzo Pérez'}};
  receiveInventory(db,{payload,signature:sign(payload,key)},key);
  const result=businessSummary(centralSummary(db,()=>key,{filters:new URLSearchParams({from:'2020-01-01',to:'2020-01-01'})}));
  assert.equal(result.registers[0].name,'Renzo');assert.equal(result.registers[0].id,'sucursal-red-caja-02');assert.equal(result.sales.length,0);
  const other=businessSummary({...result,registers:[{id:'sucursal-red-caja-01',name:'caja-01',branch_id:'sucursal-red',cashier:{name:'María López'}}]});assert.equal(other.registers[0].name,'María');
 }finally{db.close();}
});
