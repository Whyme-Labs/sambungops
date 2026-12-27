// End-to-end voice test with synthetic speech: macOS `say` renders each scenario's lines (with silent gaps
// for the agent's replies) to a WAV that headless Chrome uses as its microphone. Audio goes through the real
// path: Twilio Voice SDK -> Twilio speech-to-text -> ConversationRelay -> Worker -> Clef -> engine.
// Then it asserts what the engine recorded. Costs a few US cents of Twilio usage per run.
// Usage: node scripts/voice-e2e.mjs [baseUrl]   (needs macOS, Google Chrome, `npm i --no-save playwright-core`)
import {execFileSync} from 'node:child_process';import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {chromium} from 'playwright-core';
const U=(process.argv[2]||'https://sambungops.swmengappdev.workers.dev').replace(/\/$/,''),dir=mkdtempSync(join(tmpdir(),'voice-e2e-'));
const CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// [[slnc ms]] is `say` syntax for silence. The SDK opens the mic before the call connects (~10-15 s) and the
// greeting follows, so caller scripts lead with 25 s of silence. Gaps leave room for the agent to finish speaking.
// Faint noise under the speech: pure digital silence lets WebRTC stop sending audio, and Twilio then drops the
// call after ~20 s (alert 32014, RTP timeout). Real phones always carry some background noise.
const wav=(name,voice,script)=>{const f=join(dir,name+'.wav');execFileSync('say',['-v',voice,'-o',f,'--file-format=WAVE','--data-format=LEI16@48000',script]);
 const b=readFileSync(f),d=b.indexOf('data')+8;for(let i=d;i+1<b.length;i+=2)b.writeInt16LE(Math.max(-32768,Math.min(32767,b.readInt16LE(i)+Math.round((Math.random()-.5)*120))),i);
 writeFileSync(f,b);return f};
const browser=async audio=>chromium.launch({executablePath:CHROME,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+audio+'%noloop','--autoplay-policy=no-user-gesture-required']});
const api=(p,tok,body)=>fetch(U+p,{method:body?'POST':'GET',headers:{authorization:'Bearer '+tok,...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)}).then(async r=>({...await r.json(),status:r.status}));
let failed=0;const check=(c,m)=>{console.log((c?'  ok   ':'  FAIL ')+m);if(!c)failed++};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// locale is the browser language /call sends as the opening-language hint.
async function callerCall(name,voice,script,locale='en-US'){
 console.log('\n'+name);const b=await browser(wav(name,voice,script));const page=await (await b.newContext({permissions:['microphone'],locale})).newPage();
 // The live line allows 3 browser calls per network per 10 minutes; wait for the window rather than loosen it.
 // Safe to retry: the page asks for a token before it opens the microphone, so the WAV has not started.
 try{for(let i=0;;i++){await page.goto(U+'/call');await page.click('#call');
   // Wait until the page says how the call attempt went, then branch on it.
   const st=page.locator('#status',{hasText:/Too many demo calls|call limit for today|Connecting|Connected|failed/});await st.waitFor({timeout:30000}).catch(async e=>{console.log('  (page status: '+await page.locator('#status').textContent().catch(()=>'?')+')');throw e});
   const msg=/Too many demo calls|call limit for today/.test(await st.textContent())?await st.textContent():'';
   if(/call limit for today/.test(msg))throw Error('the line\'s daily web-call cap is used up (resets 00:00 UTC); raise SAMBUNG_MAX_WEB_CALLS for a test day');
   if(!msg)break;
   if(i>=12)throw Error('per-IP limit did not clear');console.log('  (per-IP limit reached; waiting 60 s)');await sleep(60000)}
  const t0=Date.now();
  await page.getByText('Connected').waitFor({timeout:60000}).catch(async e=>{console.log('  (page status: '+await page.locator('#status').textContent().catch(()=>'?')+')');throw e});console.log('  (connected after '+((Date.now()-t0)/1000).toFixed(1)+' s)');
  await page.locator('#links').waitFor({state:'visible',timeout:30000});
  const vendor=(await page.getAttribute('#vendor','href')).split('access=')[1],mei=(await page.getAttribute('#mei','href')).split('access=')[1];
  try{await page.waitForFunction(()=>document.getElementById('call').disabled===false,null,{timeout:150000})} // call over
  catch{console.log('  (call did not end by itself; hanging up)');await page.click('#hang').catch(()=>{});await sleep(3000)}
  return {vendor,mei}}finally{await b.close()}}

// E2E_ONLY=core,ms,zh,es runs a subset (comma list); default all.
const ONLY=process.env.E2E_ONLY?.split(','),run=k=>!ONLY||ONLY.includes(k);let s1={},v;
if(run('core')){
s1=await callerCall('Caller corrects serial, confirms, asks status (en)','Daniel',
 '[[slnc 25000]] Hi, our walk-in chiller is getting warm during lunch service. [[slnc 9000]] Eight, eight, zero, one. [[slnc 7000]] No, sorry, it is eight, eight, zero, seven. [[slnc 7000]] Yes, that is correct. [[slnc 15000]] So is anyone coming or not? [[slnc 9000]] Okay, goodbye. [[slnc 12000]]');
v=(await api('/api/case',s1.vendor)).state;
check(v?.reported,'fault reported');check(v?.serial==='COLD-8807','serial COLD-8807 recorded (got '+v?.serial+')');check(!!v?.coverage,'warranty coverage recorded');

const s2=await callerCall('Caller hedges on the readback (en)','Daniel',
 '[[slnc 25000]] My walk-in chiller is warm. [[slnc 9000]] Eight, eight, zero, seven. [[slnc 7000]] Yes, but let me double check the label first. [[slnc 9000]] Goodbye. [[slnc 12000]]');
v=(await api('/api/case',s2.vendor)).state;check(v?.reported,'fault reported');check(!v?.serial,'hedged "yes, but..." recorded no serial (got '+v?.serial+')');

// Technician: Mei goes on duty in her own browser, the desk offers and rings, Mei hedges then accepts.
console.log('\nTechnician: conditional accept refused, then "I accept", part available');
const mb=await browser(wav('mei','Daniel','[[slnc 20000]] I accept, but only tomorrow. [[slnc 8000]] I accept. [[slnc 12000]] Yes, the fan is available. [[slnc 7000]] Goodbye. [[slnc 10000]]'));
try{const page=await (await mb.newContext({permissions:['microphone']})).newPage();await page.goto(U+'/tech#access='+s1.mei);await page.click('#duty');
 await page.locator('#status',{hasText:'Waiting for the desk'}).waitFor({timeout:30000});
 const st=(await api('/api/case',s1.vendor)).state;
 check((await api('/api/event',s1.vendor,{id:'e2e-offer-'+Date.now(),type:'offer',data:{tech:'mei',slot:'tonight'},expectedRev:st.rev})).status===200,'desk offered Mei');
 const ring=await api('/api/call-technician',s1.vendor,{tech:'mei',via:'browser'});check(ring.status===200,'desk rang Mei in browser ('+ring.status+(ring.error?' '+ring.error:'')+')');
 await page.locator('#answer').waitFor({state:'visible',timeout:30000});await page.click('#answer');
 await page.getByText(/Call ended|The desk hung up/).waitFor({timeout:150000});
}finally{await mb.close()}
v=(await api('/api/case',s1.vendor)).state;
check(v?.offer?.status==='accepted','offer accepted (got '+v?.offer?.status+')');check(v?.offer?.slot==='tomorrow','counter-offer moved the visit to tomorrow (got '+v?.offer?.slot+')');check(v?.part?.available===true,'part recorded available (got '+JSON.stringify(v?.part)+')');
const ev=(await api('/api/case',s1.vendor)).events||[];check(ev.some(e=>e.actor==='technician:mei'&&/accept/i.test(e.note)),'acceptance attributed to Mei, not the desk');
}
// Languages: no menu. Deepgram multi tags each utterance; replies follow the caller (spoken from reviewed
// catalogs); an unsupported language never commits and hands the case to a person.
const t0=new Date().toISOString();
if(run('ms')){const s3=await callerCall('Caller speaks Malay, reads the serial in chunks','Amira',
 '[[slnc 25000]] Chiller kami tak sejuk. [[slnc 9000]] Lapan, lapan, kosong, tujuh. [[slnc 7000]] Ya, betul. [[slnc 15000]] Terima kasih, bye. [[slnc 12000]]');
v=(await api('/api/case',s3.vendor)).state;check(v?.serial==='COLD-8807','Malay readback confirmed, serial recorded (got '+v?.serial+')');}
if(run('zh')){const s4=await callerCall('Caller speaks Mandarin (zh-CN browser)','Tingting',
 '[[slnc 25000]] 我们的冷藏库不冷了。 [[slnc 10000]] 序列号是八八零七。 [[slnc 8000]] 对，没错。 [[slnc 16000]] 谢谢，再见。 [[slnc 12000]]','zh-CN');
v=(await api('/api/case',s4.vendor)).state;check(v?.serial==='COLD-8807','Mandarin readback confirmed, serial recorded (got '+v?.serial+')');}
if(run('es')){const s5=await callerCall('Caller speaks Spanish (unsupported)','Paulina',
 '[[slnc 25000]] Mi cámara frigorífica no enfría desde esta mañana. [[slnc 9000]] Ocho, ocho, cero, siete, por favor. [[slnc 12000]] Sí, correcto. [[slnc 8000]]');
v=(await api('/api/case',s5.vendor)).state;check(!v?.serial,'Spanish: nothing committed (got '+v?.serial+')');check(/Caller spoke es/.test(v?.escalation||''),'Spanish: case handed to a person (got '+v?.escalation+')');}
// Twilio rejects a reply language it cannot speak with alerts 64106/64107; none may appear.
const env=Object.fromEntries((await import('node:fs')).readFileSync(new URL('../.env',import.meta.url),'utf8').split('\n').filter(l=>/^\w+=/.test(l)).map(l=>[l.slice(0,l.indexOf('=')),l.slice(l.indexOf('=')+1)]));
if(env.TWILIO_ACCOUNT_SID){await sleep(5000);const al=(await (await fetch('https://monitor.twilio.com/v1/Alerts?PageSize=50&StartDate='+t0,{headers:{authorization:'Basic '+Buffer.from(env.TWILIO_ACCOUNT_SID+':'+env.TWILIO_AUTH_TOKEN).toString('base64')}})).json()).alerts||[];
 check(!al.some(a=>/^6410[67]$/.test(a.error_code)),'no Twilio language errors (alerts: '+(al.map(a=>a.error_code).join(',')||'none')+')')}
console.log('\n'+(failed?failed+' check(s) FAILED':'All checks passed')+'. '+(s1.vendor?'Vendor desk for the main case: '+U+'/desk#access='+s1.vendor:''));process.exit(failed?1:0);
