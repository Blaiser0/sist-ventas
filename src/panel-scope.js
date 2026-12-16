import {hierarchyEnabled,visibleSale,managedIds,canonicalId,managerOf,canManage} from './access.js';
export function scopeSummary(db,user,summary){
 if(!hierarchyEnabled(db)||user.role==='superadmin')return summary;
 const history=summary.sales.filter(s=>visibleSale(db,user,s)),groups=new Map(),ids=managedIds(db,user);
 for(const s of history){const g=groups.get(s.branch)||{branch:s.branch,count:0,total:0};g.count++;g.total+=s.total;groups.set(s.branch,g);}
 const total=history.reduce((n,s)=>n+s.total,0);
 const stockDevices=new Set(db.prepare('SELECT DISTINCT device,owner FROM cashier_stocks').all().filter(s=>ids.has(s.owner)).map(s=>s.device));
 return {...summary,sales:history,audit:[],registers:summary.registers.filter(r=>stockDevices.has(r.id)||ids.has(r.cashier?.id)||history.some(s=>s.device===r.id)),byBranch:[...groups.values()],totals:{count:history.length,total,average:history.length?Math.round(total/history.length):0}};
}
export function scopeInventories(db,user,data){
 if(!hierarchyEnabled(db))return data;
 const ids=user.role==='superadmin'?null:managedIds(db,user);
 return {...data,independentStock:true,boxes:data.boxes.map(b=>({...b,cashierInventories:(b.cashierInventories||[]).filter(i=>!ids||ids.has(i.owner)),products:user.role==='superadmin'?b.products:[]})).filter(b=>user.role==='superadmin'||b.cashierInventories.length)};
}
export function panelUsers(db,actor){
 const hierarchy=hierarchyEnabled(db),all=hierarchy&&actor.role==='superadmin';
 const users=[];
 for(const [table,tombstone,column,scope] of [['users','deleted_users','user_id','central'],['shared_users','shared_user_deletions','central_id','shared']]){
  const rows=db.prepare(`SELECT u.id,u.username,u.name,u.role,u.active,CASE WHEN d.${column} IS NULL THEN 0 ELSE 1 END deleted FROM ${table} u LEFT JOIN ${tombstone} d ON d.${column}=u.id`).all();
  for(const u of rows)if((all||(!u.deleted&&(!hierarchy||canManage(db,actor,u)||u.id===actor.id))))users.push({...u,scope,managerId:managerOf(db,u.id)});
 }
 return users;
}
