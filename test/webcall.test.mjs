import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHmac} from 'node:crypto';
import {voiceToken} from '../src/relay.mjs';

test('voice access token is a Twilio-shaped HS256 JWT with outgoing-only grant',()=>{
 const t=voiceToken({accountSid:'ACx',keySid:'SKy',keySecret:'shh',appSid:'APz',identity:'web-1',now:1000,ttl:600});
 const [h,p,sig]=t.split('.');assert.equal(sig,createHmac('sha256','shh').update(h+'.'+p).digest('base64url'));
 assert.deepEqual(JSON.parse(Buffer.from(h,'base64url')),{typ:'JWT',alg:'HS256',cty:'twilio-fpa;v=1'});
 const b=JSON.parse(Buffer.from(p,'base64url'));assert.equal(b.iss,'SKy');assert.equal(b.sub,'ACx');assert.equal(b.exp,1600);
 assert.deepEqual(b.grants,{identity:'web-1',voice:{outgoing:{application_sid:'APz'},incoming:{allow:false}}});
});

const start=env=>spawn(process.execPath,['src/server.mjs'],{env:{...process.env,PORT:'0',SAMBUNG_DB:':memory:',TWILIO_API_KEY:'',...env},stdio:['ignore','pipe','pipe']});
const urlOf=async c=>(await once(c.stdout,'data'))[0].toString().trim().split(' ').at(-1);
const tok=url=>fetch(url+'/api/voice-token',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
const hook=(url,body)=>fetch(url+'/twilio/voice',{method:'POST',body,headers:{'content-type':'application/x-www-form-urlencoded'}});

test('browser call: unconfigured 503; per-IP limit; session links to its own case after relay setup; busy cap',{timeout:15000},async()=>{
 let child=start({});try{const url=await urlOf(child);assert.equal((await tok(url)).status,503);
  assert.equal((await fetch(url+'/call')).headers.get('content-security-policy').includes('wss://*.twilio.com'),true);
  assert.equal((await fetch(url+'/')).headers.get('content-security-policy').includes('twilio'),false,'main app CSP stays strict');
 }finally{child.kill();await once(child,'exit')}
 const cfg={SAMBUNG_UNSIGNED_DEV:'1',TWILIO_ACCOUNT_SID:'ACtest',TWILIO_API_KEY:'SKtest',TWILIO_API_SECRET:'secret',TWIML_APP_SID:'APtest'};
 child=start(cfg);try{const url=await urlOf(child);
  const r=await tok(url);assert.equal(r.status,200);const {session,token}=await r.json();assert.match(session,/^[0-9a-f]{32}$/);assert.equal(token.split('.').length,3);
  assert.equal((await fetch(url+'/api/web-call?session=nope')).status,404);
  assert.equal((await fetch(url+'/api/web-call?session='+session)).status,202);
  assert.match(await(await hook(url,'CallSid=CAx&From=client%3Aweb-zzz')).text(),/busy/,'browser call without a session is refused');
  const from='client%3Aweb-'+session.slice(0,12);
  const xml=await(await hook(url,'CallSid=CAweb&From='+from+'&session='+session)).text();
  assert.match(await(await hook(url,'CallSid=CAweb2&From='+from+'&session='+session)).text(),/busy/,'one token, one call');
  const ws=new WebSocket(xml.match(/url="([^"]+)"/)[1].replace(/&amp;/g,'&'));await once(ws,'open');
  ws.send(JSON.stringify({type:'setup',callSid:'CAweb'}));
  let links;for(let i=0;i<40&&!links;i++){const w=await fetch(url+'/api/web-call?session='+session);if(w.status===200)links=await w.json();else await new Promise(r=>setTimeout(r,50))}
  assert.ok(links.customer&&links.vendor);
  const view=await(await fetch(url+'/api/case',{headers:{authorization:'Bearer '+links.customer}})).json();assert.ok(Array.isArray(view.lines));
  ws.close();
  assert.equal((await fetch(url+'/api/voice-token',{method:'POST',headers:{'content-type':'application/json','sec-fetch-site':'cross-site'},body:'{}'})).status,403,'cross-site minting refused');
  assert.equal((await fetch(url+'/api/voice-token',{method:'POST',body:'{}'})).status,415,'JSON only');
  assert.equal((await tok(url)).status,200);assert.equal((await tok(url)).status,200);assert.equal((await tok(url)).status,429,'3 tokens per IP per 10 min');
 }finally{child.kill();await once(child,'exit')}
 child=start({...cfg,SAMBUNG_MAX_LIVE_CALLS:'0'});try{const url=await urlOf(child);
  assert.match(await(await hook(url,'CallSid=CAbusy')).text(),/demo lines are busy/);
 }finally{child.kill();await once(child,'exit')}
});
