import { transaction, audit } from './db.js';
import { remoteAllowed } from './http.js';
import { assertSaleIntegrity } from './domain.js';
import {trustedAgent} from './tls.js';
import {fetch} from 'undici';
import {applyUserFeed} from './shared-users.js';
import {captureInventory} from './inventory.js';
import {sign} from './db.js';
import {backfillLegacyProducts} from './catalog-sync.js';
export class SyncEngine {
  constructor(db,url,key,{caPath}={}) { this.db=db; this.url=remoteAllowed(url).href.replace(/\/$/,''); this.key=key;this.agent=this.url.startsWith('https:')?trustedAgent(caPath):undefined; this.state={connected:false,running:false,paused:false,lastSuccess:null,lastError:null,durationMs:null}; }
  async request(path,options={}) { const device=this.db.prepare("SELECT value FROM settings WHERE name='local_device'").get()?.value;const response=await fetch(this.url+path,{...options,dispatcher:this.agent,headers:{Authorization:`Bearer ${this.key}`,'Content-Type':'application/json',...(device?{'X-POS-Device':device}:{})},signal:AbortSignal.timeout(3000)}); const data=await response.json(); if(!response.ok) { const e=Error(data.error||'Error central'); e.conflict=response.status===409;e.status=response.status; throw e; } return data; }
  async tick(force=false) {
    if(this.state.running) return this.state; this.state.running=true; const start=Date.now();
    try {
      await this.request('/health'); this.state.connected=true;
      if(this.state.paused) return this.state;
      const catalogBlocked=await this.syncCatalog(force);
      for(const grant of this.db.prepare("SELECT * FROM stock_allocations WHERE status='pendiente' ORDER BY rowid").all()){
        if(catalogBlocked.has(JSON.parse(grant.payload).productId)||this.db.prepare("SELECT 1 FROM catalog_events WHERE device=? AND product_id=? AND status<>'sincronizada' LIMIT 1").get(grant.device,JSON.parse(grant.payload).productId))continue;
        const result=await this.request('/stock/allocations',{method:'POST',body:JSON.stringify({payload:JSON.parse(grant.payload),signature:grant.signature})});
        if(result.accepted!==true||result.id!==grant.id)throw Error('Acuse de asignación inválido');
        this.db.prepare("UPDATE stock_allocations SET status='sincronizada' WHERE id=?").run(grant.id);
      }
      this.db.prepare("UPDATE outbox SET last_error='Esperando sincronizar el producto o su ajuste de stock con la central' WHERE sale_id IN (SELECT i.sale_id FROM sale_items i JOIN sales s ON s.id=i.sale_id JOIN catalog_events c ON c.product_id=i.product_id AND c.device=s.device WHERE c.status<>'sincronizada')").run();
      const pending=this.db.prepare("SELECT s.*,o.attempts FROM outbox o JOIN sales s ON s.id=o.sale_id WHERE o.next_at<=? AND NOT EXISTS(SELECT 1 FROM sale_items i JOIN catalog_events c ON c.product_id=i.product_id AND c.device=s.device WHERE i.sale_id=s.id AND c.status<>'sincronizada') ORDER BY s.created_at LIMIT 200").all(force?Number.MAX_SAFE_INTEGER:Date.now());
      for(const row of pending) {
        const payload=JSON.parse(row.payload),waitingCatalog=payload.items.some(i=>catalogBlocked.has(i.productId)||this.db.prepare("SELECT 1 FROM catalog_events WHERE device=? AND product_id=? AND status<>'sincronizada' LIMIT 1").get(payload.device,i.productId));
        const waitingAllocation=payload.stockOwner&&this.db.prepare("SELECT payload FROM stock_allocations WHERE device=? AND owner=? AND status='pendiente'").all(payload.device,payload.stockOwner).some(g=>payload.items.some(i=>i.productId===JSON.parse(g.payload).productId));
        if(waitingCatalog||waitingAllocation){this.db.prepare('UPDATE outbox SET last_error=? WHERE sale_id=?').run('Esperando sincronizar el producto o su asignación de stock con la central',row.id);continue;}
        try {
          try{assertSaleIntegrity(this.db,row,this.key);}catch(e){e.conflict=true;throw e;}
          const result=await this.request('/sales',{method:'POST',body:JSON.stringify({payload:JSON.parse(row.payload),signature:row.signature})});
          if(result.id!==row.id || result.accepted!==true) throw Error('Confirmación central inválida');
          transaction(this.db,()=>{this.db.prepare("UPDATE sales SET status='sincronizada' WHERE id=?").run(row.id);this.db.prepare('DELETE FROM outbox WHERE sale_id=?').run(row.id);audit(this.db,'motor','sincronizada',{id:row.id});});
          this.state.lastSuccess=new Date().toISOString(); this.state.lastError=null;
        } catch(e) {
          this.state.lastError=e.message;
          transaction(this.db,()=>{
            this.db.prepare('UPDATE outbox SET attempts=attempts+1,next_at=?,last_error=? WHERE sale_id=?').run(Date.now()+Math.min(30000,1000*2**Math.min(row.attempts,5)),e.message,row.id);
            if(e.conflict) {this.db.prepare("UPDATE sales SET status='conflicto' WHERE id=?").run(row.id);this.db.prepare('INSERT INTO conflicts(sale_id,reason,created_at) VALUES (?,?,?)').run(row.id,e.message,new Date().toISOString());}
          });
          if(!e.conflict) {this.state.connected=false;break;}
        }
      }
      await this.syncUsers();
      await this.syncInventory();
    }catch(e){this.state.connected=false;this.state.lastError=e.message;}
    finally{this.state.running=false;this.state.durationMs=Date.now()-start;}
    return this.state;
  }
  async syncCatalog(force=false){
    const device=this.db.prepare("SELECT value FROM settings WHERE name='local_device'").get()?.value;if(!device)return new Set();
    let error=null;
    if(!this.db.prepare("SELECT value FROM settings WHERE name='catalog_repair_v1'").get()){
      try{const remote=await this.request('/catalog');backfillLegacyProducts(this.db,device,this.key,remote);this.db.prepare("INSERT INTO settings VALUES ('catalog_repair_v1','1')").run();}catch(e){error=e.message;}
    }
    const blocked=new Set();
    for(const event of this.db.prepare("SELECT * FROM catalog_events WHERE status<>'sincronizada' ORDER BY priority DESC,sequence").all()){
      if(blocked.has(event.product_id))continue;
      if(!force&&event.next_at>Date.now()){blocked.add(event.product_id);continue;}
      try{const result=await this.request('/catalog/events',{method:'POST',body:JSON.stringify({payload:JSON.parse(event.payload),signature:event.signature})});if(result.id!==event.id||result.accepted!==true)throw Error('Confirmación de catálogo inválida');
        transaction(this.db,()=>{this.db.prepare("UPDATE catalog_events SET status='sincronizada',last_error=NULL WHERE id=?").run(event.id);audit(this.db,'motor','catalogo_sincronizado',{id:event.id,productId:event.product_id});});
      }catch(e){error=e.message;blocked.add(event.product_id);this.db.prepare('UPDATE catalog_events SET status=?,attempts=attempts+1,next_at=?,last_error=? WHERE id=?').run(e.conflict?'conflicto':'pendiente',Date.now()+Math.min(30000,1000*2**Math.min(event.attempts,5)),e.message,event.id);}
    }
    const pending=this.db.prepare("SELECT count(*) n FROM catalog_events WHERE status<>'sincronizada'").get().n;
    this.state.catalog={pending,error,lastChecked:new Date().toISOString()};return blocked;
  }
  async syncUsers(options={}){
    const device=this.db.prepare("SELECT value FROM settings WHERE name='local_device'").get()?.value;if(!device)return null;
    try{const feed=await this.request('/users'),result=applyUserFeed(this.db,feed,device,this.key,options);this.state.users={...result,lastSuccess:new Date().toISOString(),error:null};return result;}
    catch(e){this.state.users={...this.state.users,error:e.message};return null;}
  }
  async syncInventory(){
    const device=this.db.prepare("SELECT value FROM settings WHERE name='local_device'").get()?.value;if(!device)return null;
    try{const payload=captureInventory(this.db,device,{advance:true}),result=await this.request('/inventory/report',{method:'POST',body:JSON.stringify({payload,signature:sign(payload,this.key)})});if(result.accepted!==true||result.device!==device||result.sequence!==payload.sequence)throw Error('Acuse de inventario inválido');this.state.inventory={lastSuccess:new Date().toISOString(),error:null};return result;}
    catch(e){this.state.inventory={...this.state.inventory,error:e.message};return null;}
  }
  start() {
    const run=()=>{this.tick().catch(error=>{this.state.running=false;this.state.connected=false;this.state.lastError=error.message;});};
    this.timer=setInterval(run,5000);run();
  }
  stop() {clearInterval(this.timer);}
}
