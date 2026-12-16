// Solo presentación: no elimina registros ni cambia la información de las cajas.
const demoBranches=new Set(['lima','lima-central','lima-norte','arequipa']);
export function businessSummary(input){
  const branches=input.branches.filter(b=>!demoBranches.has(b.id)).map((b,index)=>({...b,name:b.id==='sucursal-red'?'Tienda principal':b.name===b.id?`Tienda ${index+1}`:b.name}));
  const allowed=new Set(branches.map(b=>b.id));
  const registers=input.registers.filter(r=>allowed.has(r.branch_id)).map(r=>{
    const number=r.id.match(/(?:caja-?)(\d+)$/i)?.[1];
    const cashier=r.cashier?.name?.trim().split(/\s+/)[0]||r.cashier?.username;
    return {...r,name:cashier||(r.name===r.id||/^[a-z0-9]+(?:-[a-z0-9]+)+$/.test(r.name)?`Caja ${number?Number(number):input.registers.filter(x=>x.branch_id===r.branch_id).findIndex(x=>x.id===r.id)+1}`:r.name)};
  });
  const sales=input.sales.filter(s=>allowed.has(s.branch)),groups=new Map();
  for(const s of sales){const row=groups.get(s.branch)||{branch:s.branch,count:0,total:0};row.count++;row.total+=s.total;groups.set(s.branch,row);}
  const total=sales.reduce((sum,s)=>sum+s.total,0);
  return {...input,branches,registers,sales,byBranch:[...groups.values()],totals:{count:sales.length,total,average:sales.length?Math.round(total/sales.length):0}};
}
