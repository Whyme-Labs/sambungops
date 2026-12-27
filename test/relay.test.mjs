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
 // A third miss ends the call and hands the case to a person: the register cannot be enumerated by phone.
 await said('1 2 3 4');await said('yes');await said('5 5 5 5');const out=await call.handle({type:'prompt',voicePrompt:'yes',last:true});
 assert.match(out[0].token,/still cannot match/);assert.equal(out.at(-1).type,'end');assert.match(call.state.escalation,/Three serials/);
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
import {CATALOG,TERMS,langOf,sentence} from '../src/speech.mjs';
import {techIntent} from '../src/relay.mjs';
import {profiles,slots} from '../src/engine.mjs';
test('languages: every catalog has every phrase (same arity) and every domain term; tags map to a supported language or null',()=>{
 for(const [lang,cat] of Object.entries(CATALOG)){
  for(const [k,v] of Object.entries(CATALOG.en)){assert.ok(k in cat,lang+' is missing '+k);assert.equal(typeof cat[k],typeof v,lang+'.'+k);if(typeof v==='function')assert.equal(cat[k].length,v.length,lang+'.'+k+' arity')}
  if(lang==='en')continue;
  for(const x of [...Object.values(profiles).flatMap(p=>[p.asset,p.part,p.fault]),...Object.values(slots),'Parts and labour covered','Inspection covered; parts billed separately'])assert.ok(TERMS[lang][x],lang+' is missing term '+x)}
 assert.deepEqual(['en-US','ms','id','zh','zh-CN','zh-HK','es','',undefined].map(langOf),['en','ms','ms','zh','zh',null,null,null,null]);
 assert.equal(langOf('multi','没错'),'zh');assert.equal(langOf('en','我们的冷藏库不冷了'),'zh');assert.equal(langOf('zh-HK','唔该'),null);assert.equal(langOf('multi','yes'),null);
 assert.equal(langOf('es','Chiller kami tak sejuk.'),'ms');assert.equal(langOf('es','Mi refrigerador no enfría'),null);
 assert.equal(sentence('ok'),false);assert.equal(sentence('Ya, betul.'),true);assert.equal(sentence('好的'),false);assert.equal(sentence('我接受这个工单'),true);
});
test('languages: Malay and Mandarin acceptance is exact; hedged or negated never commit',()=>{
 for(const [t,want] of [['saya terima','accept'],['Saya terima tawaran ini.','accept'],['我接受','accept'],['好的，我接受。','accept'],
  ['saya terima kalau esok','other'],['我接受，但是明天','other'],['可能我接受','other'],['我不接受','other'],['saya tolak','decline'],
  ['好的','yes'],['boleh','yes'],['零件有货','part-yes'],['零件没有货','part-no'],['alat ganti tak ada','part-no'],['alat ganti ada','part-yes']])assert.equal(techIntent(t),want,t);
 assert.equal(serialDigits('八八零七'),'8807');assert.equal(serialDigits('八，八，零，七'),'8807');
});
test('languages: reply follows the caller; one-word turns do not switch; an unsupported language never commits and escalates',async()=>{
 const turn=(call,t,lang)=>call.handle({type:'prompt',voicePrompt:t,lang,last:true}).then(r=>r[0]);
 const a=new CallSession(new Store(),{lang:'en'});await a.handle({type:'setup',callSid:'CA-zh'});
 let r=await turn(a,'冷藏库不冷了','zh-CN');assert.match(r.token,/四位序列号/);assert.equal(a.lang,'zh');
 assert.match((await turn(a,'八八零七','zh')).token,/COLD 8 8 0 7。对吗/);
 r=await turn(a,'ok','en-US');assert.match(r.token,/[\u4e00-\u9fff]/,'"ok" does not switch language');assert.equal(a.state.serial,'COLD-8807');
 const ev=a.store.db.get("SELECT body FROM events WHERE key LIKE 'call-CA-zh-%' AND body LIKE '%serial%'");assert.match(ev.body,/"lang","en-US"/,'commit records the tag it was confirmed in');
 // Mis-tagged or foreign "yes" to a readback: re-asked, not recorded.
 const b=new CallSession(new Store());await b.handle({type:'setup',callSid:'CA-es'});await turn(b,'chiller warm');await turn(b,'8 8 0 7');
 assert.match((await turn(b,'yes correct','es')).token,/nothing is recorded yet/);assert.equal(b.state.serial,null);
 // Two sentences in an unsupported language: hand off to a person.
 const c=new CallSession(new Store());await c.handle({type:'setup',callSid:'CA-es2'});
 await turn(c,'Mi refrigerador no enfría','es');const out=await c.handle({type:'prompt',voicePrompt:'Ocho ocho cero siete por favor',lang:'es',last:true});
 assert.match(out[0].token,/only confirm details in English, Bahasa Melayu or Mandarin/);assert.equal(out.at(-1).type,'end');
 assert.match(c.state.escalation,/Caller spoke es/);assert.equal(c.state.serial,null);
});

test('direct dial-ins: per-caller and daily caps answer busy instead of connecting',{timeout:10000},async()=>{
 const c=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:',TWILIO_AUTH_TOKEN:'',SAMBUNG_UNSIGNED_DEV:'1',SAMBUNG_MAX_LIVE_CALLS:'50',SAMBUNG_MAX_PER_CALLER:'2',SAMBUNG_MAX_PHONE_CALLS:'3'},stdio:['ignore','pipe','pipe']});
 try{const url=(await once(c.stdout,'data'))[0].toString().trim().split(' ').at(-1);
  const dial=from=>fetch(url+'/twilio/voice',{method:'POST',body:'CallSid=CA'+Math.random()+'&From='+encodeURIComponent(from),headers:{'content-type':'application/x-www-form-urlencoded'}}).then(r=>r.text());
  assert.match(await dial('+60111'),/ConversationRelay/);assert.match(await dial('+60111'),/ConversationRelay/);
  assert.match(await dial('+60111'),/<Reject reason="busy"\/>/,'third call from the same number');
  assert.match(await dial('+60222'),/ConversationRelay/);assert.match(await dial('+60333'),/<Reject reason="busy"\/>/,'daily total of 3 reached');
 }finally{c.kill();await once(c,'exit')}
});

test('direct dial-ins: when every line is busy, extra callers are rejected unanswered',{timeout:10000},async()=>{
 const c=spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:',TWILIO_AUTH_TOKEN:'',SAMBUNG_UNSIGNED_DEV:'1',SAMBUNG_MAX_LIVE_CALLS:'1'},stdio:['ignore','pipe','pipe']});
 try{const url=(await once(c.stdout,'data'))[0].toString().trim().split(' ').at(-1);
  const dial=from=>fetch(url+'/twilio/voice',{method:'POST',body:'CallSid=CA'+Math.random()+'&From='+encodeURIComponent(from),headers:{'content-type':'application/x-www-form-urlencoded'}}).then(r=>r.text());
  assert.match(await dial('+60111'),/ConversationRelay/);assert.match(await dial('+60222'),/<Reject reason="busy"\/>/);
 }finally{c.kill();await once(c,'exit')}
});
