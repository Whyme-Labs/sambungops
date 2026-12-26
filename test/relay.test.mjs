import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {Store} from '../src/store.mjs';
import {CallSession,twilioSignature,validSignature,serialDigits,twiml} from '../src/relay.mjs';

test('Twilio signature matches the published example and rejects tampering',()=>{
 const url='https://mycompany.com/myapp.php?foo=1&bar=2',p={CallSid:'CA1234567890ABCDE',Caller:'+12349013030',Digits:'1234',From:'+12349013030',To:'+18005551212'};
 assert.equal(twilioSignature('12345',url,p),'0/KCTR6DLpKmkAf8muzZqo1nDgQ=');
 assert.ok(validSignature('12345',url,p,'0/KCTR6DLpKmkAf8muzZqo1nDgQ='));
 assert.ok(!validSignature('12345',url,{...p,Digits:'9'},'0/KCTR6DLpKmkAf8muzZqo1nDgQ='));
 assert.ok(!validSignature('12345',url,p,undefined));
 assert.match(twiml('wss://x.test/twilio/relay?a=1&b=2'),/url="wss:\/\/x.test\/twilio\/relay\?a=1&amp;b=2"/);
});

test('spoken serials normalise; partial or guessed digits do not',()=>{
 assert.equal(serialDigits('it is cold eight eight zero seven'),'8807');
 assert.equal(serialDigits('8 8 0 1'),'8801');
 assert.equal(serialDigits('lapan lapan kosong tujuh'),'8807');
 assert.equal(serialDigits('Delapan, delapan, 0 7'),'8807'); // Malay as transcribed by Deepgram multi (tagged id)
 assert.equal(serialDigits('eight eight zero'),null);
 assert.equal(serialDigits('88071'),null);
});

test('call: report, corrected serial readback, explicit yes commits; nothing else is claimed',async()=>{
 const store=new Store(),call=new CallSession(store);const said=async t=>(await call.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await call.handle({type:'setup',callSid:'CA-test'});
 assert.deepEqual(await call.handle({type:'prompt',voicePrompt:'my chiller',last:false}),[]);
 assert.match(await said('Our walk-in chiller is getting warm'),/serial number/);
 assert.equal(call.state.reported,true);
 assert.match(await said('it is 8 8 0 1'),/COLD 8 8 0 1\. Is that correct/);
 assert.match(await said('no sorry, eight eight zero seven'),/8 8 0 7/);
 assert.equal(call.state.serial,null,'readback alone commits nothing');
 assert.match(await said('maybe'),/nothing is recorded yet. I heard serial COLD 8 8 0 7. Is that correct/);
 assert.equal(call.state.serial,null,'hesitation commits nothing');
 const r=await said('yes');
 assert.match(r,/COLD-8807/);assert.match(r,/No inspection appointment is confirmed/);assert.match(r,/Repair is not confirmed complete/);
 assert.equal(call.state.coverage.ref,'S-07 §4');
 assert.match(await said('it is working again'),/cannot close/);assert.equal(call.state.closed,false);
 const vendor=store.view(store.auth(call.links.vendor));assert.ok(vendor.events.every(e=>e.correlation.startsWith('call-CA-test-')));
 const bye=await call.handle({type:'prompt',voicePrompt:'bye',last:true});assert.equal(bye.at(-1).type,'end');
});

test('call: serial outside the register is refused and not recorded',async()=>{
 const store=new Store(),call=new CallSession(store);await call.handle({type:'setup',callSid:'CA2'});
 const said=async t=>(await call.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await said('fridge broken, serial nine nine nine nine');
 assert.match(await said('yes'),/cannot find/);assert.equal(call.state.serial,null);
});

test('HTTP + WebSocket relay: unsigned refused by default; dev mode completes a turn',{timeout:10000},async()=>{
 const start=env=>{const c=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:',TWILIO_AUTH_TOKEN:'',...env},stdio:['ignore','pipe','pipe']});return c};
 const urlOf=async c=>(await once(c.stdout,'data'))[0].toString().trim().split(' ').at(-1);
 let child=start({});try{const url=await urlOf(child);
  assert.equal((await fetch(url+'/twilio/voice',{method:'POST',body:'CallSid=CA1',headers:{'content-type':'application/x-www-form-urlencoded'}})).status,403);
 }finally{child.kill();await once(child,'exit')}
 child=start({SAMBUNG_UNSIGNED_DEV:'1'});try{const url=await urlOf(child);
  const xmlRes=await(await fetch(url+'/twilio/voice',{method:'POST',body:'CallSid=CA1',headers:{'content-type':'application/x-www-form-urlencoded'}})).text();
  assert.match(xmlRes,/<ConversationRelay url="ws:\/\/127\.0\.0\.1:\d+\/twilio\/relay\?ticket=[0-9a-f]{36}"/);
  const relay=xmlRes.match(/url="([^"]+)"/)[1].replace(/&amp;/g,'&');
  const noTicket=new WebSocket(url.replace('http','ws')+'/twilio/relay');await once(noTicket,'error');
  const ws=new WebSocket(relay);await once(ws,'open');
  const replay=new WebSocket(relay);await once(replay,'error');
  const reply=new Promise(r=>ws.addEventListener('message',e=>r(JSON.parse(e.data))));
  ws.send(JSON.stringify({type:'setup',callSid:'CA1'}));ws.send(JSON.stringify({type:'prompt',voicePrompt:'The walk-in chiller has been getting warmer all through the lunch service and the stock is at risk, please help. '.repeat(2)+'Serial eight eight zero seven.',last:true}));
  const m=await reply;assert.equal(m.type,'text');assert.match(m.token,/8 8 0 7/);ws.close();
 }finally{child.kill();await once(child,'exit')}
});

test('call: serial is locked once dispatch has started on it',async()=>{
 const store=new Store(),call=new CallSession(store);await call.handle({type:'setup',callSid:'CA3'});
 const said=async t=>(await call.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await said('chiller warm, serial 8807');await said('yes');
 store.apply(call.vendor,{id:'desk-offer',type:'offer',data:{tech:'mei',slot:'tonight'},expectedRev:call.state.rev});
 assert.match(await said('actually it is 8801'),/locked/);assert.equal(call.state.serial,'COLD-8807');assert.equal(call.state.offer.status,'pending');
});

test('call: desk change between readback and yes makes the serial commit stale',async()=>{
 const store=new Store(),call=new CallSession(store);await call.handle({type:'setup',callSid:'CA4'});
 const said=async t=>(await call.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await said('chiller warm, serial 8801');await said('yes');
 await said('sorry it is 8807');
 store.apply(call.vendor,{id:'desk-offer',type:'offer',data:{tech:'mei',slot:'tonight'},expectedRev:call.state.rev});
 assert.match(await said('yes'),/changed while we were talking/);assert.equal(call.state.serial,'COLD-8801');assert.equal(call.state.offer.status,'pending');
});

test('intent fixture: the deterministic fallback never turns a hedge or negation into a commitment',async()=>{
 const {readFileSync}=await import('node:fs');const {interpret,techIntent}=await import('../src/relay.mjs');
 const commit=(c,x)=>x==='accept'||x==='part-yes'||(x==='yes'&&c.leg==='caller'&&c.ctx!=='open');
 for(const c of JSON.parse(readFileSync(new URL('./fixtures/intents.json',import.meta.url)))){
  const got=c.leg==='caller'?interpret(c.text).intent:techIntent(c.text);
  if(commit(c,got))assert.equal(got,c.want,'false commitment on "'+c.text+'"')}});

test('Clef interpreter: vetoes and fallbacks hold even when the model is confidently wrong',async()=>{
 const {clefInterpreter,clefTechInterpreter}=await import('../src/relay.mjs');
 const fake=(choice,firm=0.99,extra={})=>async()=>({intent:{choice,probabilities:{[choice]:0.99,...extra}},firm:{noul:firm}});
 const serial={kind:'serial',serial:'COLD-8807'};
 assert.equal((await clefInterpreter(fake('yes'))('yes but let me double check',serial)).intent,'other','hedge veto');
 assert.equal((await clefInterpreter(fake('yes'))('tak betul',serial)).intent,'other','Malay negation veto');
 assert.equal((await clefInterpreter(fake('yes',0.5))('yes',serial)).intent,'other','not unconditional -> ask again');
 assert.equal((await clefInterpreter(fake('yes'))('yes',serial)).intent,'yes');
 assert.deepEqual(await clefInterpreter(fake('other'))('eight eight zero seven',serial),{intent:'serial',serial:'8807'},'digits stay deterministic');
 assert.equal((await clefInterpreter(async()=>{throw Error('down')})('yes',serial)).intent,'yes','error falls back to grammar');
 assert.equal((await clefInterpreter(()=>new Promise(()=>{}),{ms:50})('maybe',serial)).intent,'other','timeout falls back');
 const confirm={kind:'confirm'},split=async()=>({intent:{choice:'yes',probabilities:{yes:0.6,restored:0.35}},firm:{noul:0.98}});
 assert.equal((await clefInterpreter(split)('yes you can close it',confirm)).intent,'yes','restored+yes add up on the close question');
 assert.equal(await clefTechInterpreter(fake('accept'))('I accept if parts are covered',false),'other','conditional accept vetoed');
 assert.equal(await clefTechInterpreter(fake('accept'))("I don't accept",false),'other','negated accept vetoed');
 assert.equal(await clefTechInterpreter(fake('accept'))('saya terima',false),'accept');
 assert.equal(await clefTechInterpreter(fake('part-yes'))('part takde stock',true),'other','negated part-yes vetoed');
});
test('call: a serial read in chunks is joined, still needs the readback yes; anything else drops the held digits',async()=>{
 const store=new Store(),call=new CallSession(store);const said=async t=>(await call.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await call.handle({type:'setup',callSid:'CA-chunks'});await said('Chiller kami tak sejuk');
 assert.match(await said('Delapan. Delapan.'),/I have 8 8\. Please go on/);
 assert.match(await said('Kosong tujuh'),/COLD 8 8 0 7\. Is that correct/);assert.equal(call.state.serial,null);
 assert.match(await said('Ya, betul.'),/COLD-8807/);
 const c2=new CallSession(new Store());const s2=async t=>(await c2.handle({type:'prompt',voicePrompt:t,last:true})).map(m=>m.token).join(' ');
 await c2.handle({type:'setup',callSid:'CA-chunks2'});await s2('chiller warm');await s2('8 8');await s2('what?');
 assert.match(await s2('0 7'),/I have 0 7/,'held digits are dropped after an unrelated turn');
});
