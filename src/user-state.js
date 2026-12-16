import {hierarchyEnabled,canonicalId,visibleSale,canManage,managerOf} from './access.js';
import {cashierCatalog,userInventories} from './cashier-stock.js';
export function scopedLocalState(db,user,state){
 if(!hierarchyEnabled(db))return state;
 const history=state.sales.filter(s=>visibleSale(db,user,s)),ids=new Set(history.map(s=>s.id));
 return {...state,independentStock:true,user:{...user,managerId:managerOf(db,user.id)},products:cashierCatalog(db,state.device,user),sales:history,queue:state.queue.filter(q=>ids.has(q.sale_id)),conflicts:state.conflicts.filter(c=>ids.has(c.sale_id)),movements:state.movements.filter(m=>ids.has(m.sale_id)),audit:user.role==='superadmin'?state.audit:[],users:state.users.filter(u=>canManage(db,user,u)||u.id===user.id).map(u=>({...u,managerId:managerOf(db,u.id)})),cashierInventories:userInventories(db,state.device).filter(i=>user.role==='superadmin'||(user.role==='cajero'?i.owner===canonicalId(db,user.id):i.managerId===canonicalId(db,user.id)))};
}
