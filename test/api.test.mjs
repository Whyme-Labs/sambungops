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

test('malformed request and oversized body do not crash the server',{timeout:10000},async()=>{
 const {spawn}=await import('node:child_process');const net=await import('node:net');
 const child=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:'},stdio:['ignore','pipe','pipe']});
 try{const url=await new Promise(r=>child.stdout.on('data',d=>{const m=String(d).match(/http:\/\/[\d.:]+/);if(m)r(m[0])}));
  await new Promise(r=>{const s=net.connect(new URL(url).port,'127.0.0.1',()=>{s.write('GET //:: HTTP/1.1\r\nHost: x\r\nX-Bad: a\r\n\r\n')});s.on('data',()=>s.destroy());s.on('close',r)});
  const big=await fetch(url+'/api/demo',{method:'POST',headers:{'content-type':'application/json'},body:'{"p":"'+'x'.repeat(20000)+'"}'});assert.equal(big.status,413);
  assert.equal((await fetch(url+'/api/demo',{method:'POST',headers:{'content-type':'application/json'},body:'{}'})).status,201,'still alive');
 }finally{child.kill()}});
