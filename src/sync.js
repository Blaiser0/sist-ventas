import { transaction, audit } from './db.js';
import { remoteAllowed } from './http.js';
import { assertSaleIntegrity } from './domain.js';
import {trustedAgent} from './tls.js';
import {fetch} from 'undici';
import {applyUserFeed} from './shared-users.js';
import {captureInventory} from './inventory.js';
import {sign} from './db.js';
export class SyncEngine {
  constructor(db,url,key,{caPath}={}) { this.db=db; this.url=remoteAllowed(url).href.replace(/\/$/,''); this.key=key;this.agent=this.url.startsWith('https:')?trustedAgent(caPath):undefined; this.state={connected:false,running:false,paused:false,lastSuccess:null,lastError:null,durationMs:null}; }
  async request(path,options={}) { const device=this.db.prepare("SELECT value FROM settings WHERE name='local_device'").get()?.value;const response=await fetch(this.url+path,{...options,dispatcher:this.agent,headers:{Authorization:`Bearer ${this.key}`,'Content-Type':'application/json',...(device?{'X-POS-Device':device}:{})},signal:AbortSignal.timeout(3000)}); const data=await response.json(); if(!response.ok) { const e=Error(data.error||'Error central'); e.conflict=response.status===409;e.status=response.status; throw e; } return data; }
  async tick(force=false) {
    if(this.state.running) return this.state; this.state.running=true; const start=Date.now();
    try {
      await this.request('/health'); this.state.connected=true;
      if(this.state.paused) return this.state;
      const pending=this.db.prepare('SELECT s.*,o.attempts FROM outbox o JOIN sales s ON s.id=o.sale_id WHERE o.next_at<=? ORDER BY s.created_at LIMIT 200').all(force?Number.MAX_SAFE_INTEGER:Date.now());
      for(const row of pending) {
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
  start() { this.timer=setInterval(()=>this.tick(),5000); this.tick(); }
  stop() {clearInterval(this.timer);}
}
