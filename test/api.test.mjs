import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
test('HTTP integration: scoped writes, replay receipt, stale reject, role-specific views', {timeout:10000}, async()=>{
 const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:'},stdio:['ignore','pipe','pipe']});try{
 const [bytes]=await once(child.stdout,'data');const url=bytes.toString().trim().split(' ').at(-1);
 const req=(path,token,body)=>fetch(url+path,{method:body?'POST':'GET', headers:{...(token?{authorization:'Bearer '+token}:{}),...(body?{'content-type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
 assert.equal((await req('/')).status,200);const res=await req('/api/demo',null,{profile:'cold'});assert.equal(res.status,201);const {links}=await res.json();
 let r=await req('/api/event',links.customer,{type:'report',data:{},expectedRev:0,id:'from-phone'});assert.equal(r.status,200);assert.equal((await r.json()).view.events,undefined);
 r=await req('/api/event',links.customer,{type:'report',data:{},expectedRev:0,id:'from-phone'});assert.equal((await r.json()).replay,true);
 r=await req('/api/event',links.customer,{type:'serial',data:{serial:'COLD-8807'},expectedRev:1,id:'wrong-role'});assert.equal(r.status,403);
 r=await req('/api/event',links.vendor,{type:'serial',data:{serial:'COLD-8807'},expectedRev:0,id:'stale'});assert.equal(r.status,409);
 r=await req('/api/case',links.vendor);assert.equal((await r.json()).events.length,1);
 r=await req('/api/case',links['technician:kai']);assert.equal((await r.json()).site,undefined);
 r=await req('/api/case','bogus');assert.equal(r.status,403);
 }finally{child.kill('SIGTERM');await once(child,'exit')}
});
