// A real SQLite database behind a small D1-shaped binding. Not hosted D1.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Store} from '../src/store.mjs';
import worker from '../src/worker.mjs';
function env(){const {db}=new Store();const DB={prepare(q){return {bind(...args){const stmt=db.prepare(q);
return {first:()=>stmt.get(...args),all:()=>({results:stmt.all(...args)}),run:()=>stmt.run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};return {DB,SYNTHETIC_PREVIEW:'enabled'}}
test('Worker refuses unconfigured preview and exercises SQLite-backed D1 adapter, stale concurrent commands',async()=>{
 const e=env();const post=async(path,body,token)=>worker.fetch(new Request('https://example.test'+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),e);
 assert.equal((await worker.fetch(new Request('https://example.test/'),{})).status,503);
 const r=await post('/api/demo',{profile:'cold'});assert.equal(r.status,201);
 const {links}=await r.json();const c={type:'report',expectedRev:0,data:{},id:'worker-turn'};
 const pair=await Promise.all([post('/api/event',c,links.customer),post('/api/event',{...c,id:'another'},links.customer)]);
 assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
 const ok=await pair.find(x=>x.status===200).json();assert.equal(ok.acceptedRev,1);assert.equal(ok.view.events,undefined);
 const replay=await post('/api/event',c,links.customer);assert.equal((await replay.json()).replay,true);
 const duplicate=await post('/api/event',{...c,type:'confirm'},links.customer);assert.equal(duplicate.status,409);
});
