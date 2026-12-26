import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {Store} from '../src/store.mjs';
import {sceneCommand} from '../src/demo.mjs';
import {TechnicianCallSession,placeCall,techIntent} from '../src/relay.mjs';

// Case with inspection offer 1 pending for Iman (scenes 0-5).
function offered(){const store=new Store(),{links}=store.create();const vendor=store.auth(links.vendor);
 for(let i=0;i<=5;i++){const {actor,cmd}=sceneCommand(i,store.state(vendor));store.apply(store.auth(links[actor]),cmd)}
 return {store,links,vendor}}
const session=async(store,links,tech='iman')=>{const c=new TechnicianCallSession(store,store.auth(links['technician:'+tech]));const g=await c.handle({type:'setup',callSid:'CAtech'});
 const said=async t=>(await c.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token||m.type).join(' ');return {c,greet:g.map(m=>m.token||m.type).join(' '),said}};

test('technician intents: hedged or plain yes never accept',()=>{
 for(const t of ['maybe I accept','I accept if the part comes','I think I can','yes but I cannot','yes'])assert.notEqual(techIntent(t),'accept',t);
 assert.equal(techIntent('Yes, I accept'),'accept');assert.equal(techIntent("no, I can't make it"),'decline');
 assert.equal(techIntent('the part is not available'),'part-no');
 for(const t of ["I won't accept it","I don't accept the job",'not accepted',"I can't accept the offer"])assert.notEqual(techIntent(t),'accept',t);
 for(const t of ["the part isn't available",'part has not arrived',"we don't have the part available",'no part available'])assert.notEqual(techIntent(t),'part-yes',t);
 assert.equal(techIntent("the part isn't available"),'part-no');assert.equal(techIntent('the part is available'),'part-yes');assert.equal(techIntent('yes but I cannot'),'other');
 for(const t of ['I cant accept it','I wont accept the job','I dont accept','i accept nothing until I see the quote','I accept it, not tonight though','I‘m sorry I can’t, I accept nothing'])assert.notEqual(techIntent(t),'accept',t);
 for(const t of ['we dont have the part available','part hasnt arrived','the part isnt available'])assert.notEqual(techIntent(t),'part-yes',t);
 for(const t of ['I accept','I accept.','Okay, I accept the inspection','yes I accept offer 2'])assert.equal(techIntent(t),'accept',t);
});

test('outbound leg: offer read from engine, only explicit acceptance commits, then part status',async()=>{
 const {store,links,vendor}=offered();const {greet,said}=await session(store,links);
 for(const x of ['Iman Rahman','inspection offer 1','Today, 9:00 pm MYT','Kopi Selatan','inspection only, not an approved repair'])assert.ok(greet.includes(x),x);
 assert.match(await said('maybe, if I finish early'),/nothing has been recorded/);
 assert.match(await said('yes'),/say the words I accept/);
 assert.equal(store.state(vendor).offer.status,'pending');
 assert.match(await said('Yes, I accept'),/Recorded: you accepted inspection 1/);
 assert.equal(store.state(vendor).offer.status,'accepted');
 assert.match(await said('the evaporator fan part is out of stock'),/unavailable/);
 assert.equal(store.state(vendor).part.available,false);
 assert.ok(store.view(vendor).events.slice(-2).every(e=>e.actor==='technician:iman'&&e.correlation.startsWith('call-CAtech-')));
});

test('outbound leg: decline, wrong technician, and offer replaced mid-call',async()=>{
 let {store,links,vendor}=offered();let t=await session(store,links);
 assert.match(await t.said("no sorry, I can't tonight"),/declined inspection 1.*end/);assert.equal(store.state(vendor).offer.status,'declined');
 ({store,links,vendor}=offered());t=await session(store,links,'mei');assert.match(t.greet,/no longer open.*end/);
 ({store,links,vendor}=offered());t=await session(store,links);
 store.apply(vendor,{id:'desk-noanswer',type:'unanswered',data:{offerNo:1},expectedRev:store.state(vendor).rev});
 store.apply(vendor,{id:'desk-reoffer',type:'offer',data:{tech:'iman',slot:'tomorrow'},expectedRev:store.state(vendor).rev});
 assert.match(await t.said('I accept'),/changed while we were talking, so nothing was recorded/);
 assert.equal(store.state(vendor).offer.status,'pending');assert.equal(store.state(vendor).offer.no,2);
});

test('placeCall: CallSid on success; failure or junk throws CALL_FAILED',async()=>{
 const args={sid:'ACx',token:'t',from:'+1',to:'+2',url:'https://x.test/twilio/voice?leg=1'};let sent;
 const ok=async(u,o)=>{sent={u,o};return new Response(JSON.stringify({sid:'CA'+'a'.repeat(32)}),{status:201})};
 assert.equal(await placeCall({...args,fetch:ok}),'CA'+'a'.repeat(32));
 assert.match(sent.u,/\/Accounts\/ACx\/Calls\.json$/);assert.equal(sent.o.headers.authorization,'Basic '+Buffer.from('ACx:t').toString('base64'));assert.equal(new URLSearchParams(sent.o.body).get('To'),'+2');
 await assert.rejects(placeCall({...args,fetch:async()=>new Response('{"message":"nope"}',{status:400})}),{code:'CALL_FAILED'});
 await assert.rejects(placeCall({...args,fetch:async()=>{throw Error('net')}}),{code:'CALL_FAILED'});
});

test('HTTP: call-technician refuses unconfigured, uses server-side number, single-use leg, Twilio failure records nothing',{timeout:15000},async()=>{
 const got=[];let fail=false;
 const twilio=http.createServer(async(req,res)=>{let b='';for await(const c of req)b+=c;got.push({url:req.url,auth:req.headers.authorization,body:new URLSearchParams(b)});res.writeHead(fail?500:201,{'content-type':'application/json'});res.end(JSON.stringify(fail?{message:'down'}:{sid:'CA'+'b'.repeat(32)}))}).listen(0,'127.0.0.1');await once(twilio,'listening');
 const start=env=>spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:',...env},stdio:['ignore','pipe','pipe']});
 const urlOf=async c=>(await once(c.stdout,'data'))[0].toString().trim().split(' ').at(-1);
 const setup=async url=>{const req=(p,tok,b,desk='desk-test')=>fetch(url+p,{method:'POST',headers:{'content-type':'application/json','x-desk-secret':desk,...(tok?{authorization:'Bearer '+tok}:{})},body:JSON.stringify(b)});
  const {links}=await(await req('/api/demo',null,{profile:'cold'})).json();const ev=(i,tok,cmd)=>req('/api/event',tok,cmd);
  const view=async()=>(await(await fetch(url+'/api/case',{headers:{authorization:'Bearer '+links.vendor}})).json());
  for(let i=0;i<=5;i++){const v=await view();const {actor,cmd}=sceneCommand(i,v.state);await ev(i,links[actor],cmd)}return {req,links,view}};
 let child=start({TWILIO_ACCOUNT_SID:'',TWILIO_AUTH_TOKEN:''});try{const url=await urlOf(child);const {req,links,view}=await setup(url);const before=(await view()).events.length;
  const r=await req('/api/call-technician',links.vendor,{tech:'iman'});assert.equal(r.status,503);assert.equal((await r.json()).code,'NOT_CONFIGURED');
  assert.equal((await req('/api/call-technician',links.customer,{tech:'iman'})).status,403);
  assert.equal((await view()).events.length,before);assert.equal(got.length,0);
  assert.equal((await fetch(url+'/twilio/voice?leg=abc',{method:'POST',body:'CallSid=CA1',headers:{'content-type':'application/x-www-form-urlencoded'}})).status,403);
 }finally{child.kill();await once(child,'exit')}
 child=start({SAMBUNG_UNSIGNED_DEV:'1',PUBLIC_URL:'https://demo.example.test',TWILIO_ACCOUNT_SID:'ACtest',TWILIO_AUTH_TOKEN:'test-token',SAMBUNG_DESK_SECRET:'desk-test',TWILIO_FROM_NUMBER:'+15550000000',TECH_PHONE_IMAN:'+15551112222',TWILIO_API_BASE:'http://127.0.0.1:'+twilio.address().port});
 let url2;try{const url=await urlOf(child);const {req,links,view}=await setup(url);
  assert.equal((await req('/api/call-technician',links.vendor,{tech:'iman'},'wrong')).status,403,'vendor link alone cannot place calls');assert.equal(got.length,0);
  assert.equal((await req('/api/call-technician',links.vendor,{tech:'mei'})).status,422);
  const r=await req('/api/call-technician',links.vendor,{tech:'iman',to:'+19998887777',To:'+19998887777'});assert.equal(r.status,200);const {callSid}=await r.json();
  const call=got.at(-1);assert.equal(call.body.get('To'),'+15551112222');assert.equal(call.body.get('From'),'+15550000000');assert.equal(call.auth,'Basic '+Buffer.from('ACtest:test-token').toString('base64'));
  const legUrl=call.body.get('Url');assert.match(legUrl,/^https:\/\/demo\.example\.test\/twilio\/voice\?leg=[0-9a-f]{36}$/);for(const t of Object.values(links))assert.ok(!legUrl.includes(t));
  const hook=(sid)=>fetch(url+new URL(legUrl).pathname+new URL(legUrl).search,{method:'POST',body:'CallSid='+sid,headers:{'content-type':'application/x-www-form-urlencoded'}});
  const xml=await(await hook(callSid)).text();assert.doesNotMatch(xml,/welcomeGreeting/);
  assert.equal((await hook(callSid)).status,403,'leg is single-use');
  const ws=new WebSocket(xml.match(/url="([^"]+)"/)[1].replace(/&amp;/g,'&').replace('wss://demo.example.test',url.replace('http','ws')));await once(ws,'open');
  const msgs=[];const next=()=>new Promise(r=>ws.addEventListener('message',e=>r(JSON.parse(e.data)),{once:true}));
  let m=next();ws.send(JSON.stringify({type:'setup',callSid}));assert.match((await m).token,/Iman Rahman.*tawaran pemeriksaan 1/);
  // Opened in Iman's language (Malay); he answers in English, so the reply switches to English.
  m=next();ws.send(JSON.stringify({type:'prompt',voicePrompt:'I accept',lang:'en-US',last:true}));const reply=await m;assert.match(reply.token,/accepted inspection 1/);assert.equal(reply.lang,undefined);ws.close();
  assert.equal((await view()).state.offer.status,'accepted');
  // Twilio failure on a fresh case: nothing recorded.
  const c2=await setup(url);assert.equal((await c2.req('/api/call-technician',c2.links.vendor,{tech:'iman'})).status,429,'per-tech cooldown');
  child.kill();await once(child,'exit');child=start({SAMBUNG_UNSIGNED_DEV:'1',PUBLIC_URL:'https://demo.example.test',TWILIO_ACCOUNT_SID:'ACtest',TWILIO_AUTH_TOKEN:'test-token',SAMBUNG_DESK_SECRET:'desk-test',TWILIO_FROM_NUMBER:'+15550000000',TECH_PHONE_IMAN:'+15551112222',TWILIO_API_BASE:'http://127.0.0.1:'+twilio.address().port});url2=await urlOf(child);
  const b=await setup(url2);const n=(await b.view()).events.length;fail=true;
  const f=await b.req('/api/call-technician',b.links.vendor,{tech:'iman'});assert.equal(f.status,502);assert.equal((await b.view()).events.length,n);assert.equal((await b.view()).state.offer.status,'pending');
 }finally{child.kill();await once(child,'exit');twilio.close()}
});
