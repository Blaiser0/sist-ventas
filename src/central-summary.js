import {verify} from './db.js';
import {sales} from './domain.js';
const peruDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'});

export function centralSummary(db,keyForDevice,{device,filters=new URLSearchParams()}={}){
  const from=filters.get('from')||'',to=filters.get('to')||'',branch=filters.get('branch')||'',box=filters.get('device')||'';
  for(const value of [from,to])if(value&&(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value))throw Error('Fecha inválida; utiliza AAAA-MM-DD');
  if(from&&to&&from>to)throw Error('La fecha inicial debe ser anterior a la final');
  const day=date=>peruDay.format(new Date(date));
  const allSales=sales(db,keyForDevice),cashiers=new Map();
  for(const s of allSales)if(!cashiers.has(s.device))cashiers.set(s.device,{person:s.cashier,date:s.createdAt});
  for(const row of db.prepare('SELECT device,payload,signature FROM inventory_reports').all()){
    if(device&&row.device!==device)continue;
    const p=JSON.parse(row.payload);
    if(!verify(p,row.signature,keyForDevice(row.device)))throw Error('Firma de inventario almacenado inválida');
    if(p.lastCashier&&(!cashiers.has(row.device)||Date.parse(p.capturedAt)>=Date.parse(cashiers.get(row.device).date)))cashiers.set(row.device,{person:p.lastCashier,date:p.capturedAt});
  }
  const registers=(device?db.prepare('SELECT * FROM registers WHERE id=?').all(device):db.prepare('SELECT * FROM registers').all()).map(r=>({...r,cashier:cashiers.get(r.id)?.person||null}));
  const history=allSales.filter(s=>{
    const date=day(s.createdAt);return (!device||s.device===device)&&(!branch||s.branch===branch)&&(!box||s.device===box)&&(!from||date>=from)&&(!to||date<=to);
  });
  const total=history.reduce((n,s)=>n+s.total,0),groups=new Map();
  for(const s of history){const g=groups.get(s.branch)||{branch:s.branch,count:0,total:0};g.count++;g.total+=s.total;groups.set(s.branch,g);}
  return {sales:history,registers,branches:db.prepare('SELECT * FROM branches').all(),audit:device?[]:db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 100').all(),scope:device?'caja':'cadena',totals:{count:history.length,total,average:history.length?Math.round(total/history.length):0},byBranch:[...groups.values()],filters:{from,to,branch,device:box},queriedAt:new Date().toISOString()};
}
