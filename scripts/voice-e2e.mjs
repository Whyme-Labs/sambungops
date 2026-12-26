// End-to-end voice test with synthetic speech: macOS `say` renders each scenario's lines (with silent gaps
// for the agent's replies) to a WAV that headless Chrome uses as its microphone. Audio goes through the real
// path: Twilio Voice SDK -> Twilio speech-to-text -> ConversationRelay -> Worker -> Clef -> engine.
// Then it asserts what the engine recorded. Costs a few US cents of Twilio usage per run.
// Usage: node scripts/voice-e2e.mjs [baseUrl]   (needs macOS, Google Chrome, `npm i --no-save playwright-core`)
import {execFileSync} from 'node:child_process';import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {chromium} from 'playwright-core';
const U=(process.argv[2]||'https://sambungops.swmengappdev.workers.dev').replace(/\/$/,''),dir=mkdtempSync(join(tmpdir(),'voice-e2e-'));
const CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// [[slnc ms]] is `say` syntax for silence. The SDK opens the mic before the call connects (~10-15 s) and the
// greeting follows, so caller scripts lead with 25 s of silence. Gaps leave room for the agent to finish speaking.
const wav=(name,voice,script)=>{const f=join(dir,name+'.wav');execFileSync('say',['-v',voice,'-o',f,'--file-format=WAVE','--data-format=LEI16@48000',script]);return f};
const browser=async audio=>chromium.launch({executablePath:CHROME,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+audio+'%noloop','--autoplay-policy=no-user-gesture-required']});
const api=(p,tok,body)=>fetch(U+p,{method:body?'POST':'GET',headers:{authorization:'Bearer '+tok,...(body?{'content-type':'application/json'}:{})},body:body&&JSON.stringify(body)}).then(async r=>({...await r.json(),status:r.status}));
let failed=0;const check=(c,m)=>{console.log((c?'  ok   ':'  FAIL ')+m);if(!c)failed++};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function callerCall(name,voice,script){
 console.log('\n'+name);const b=await browser(wav(name,voice,script));const page=await (await b.newContext({permissions:['microphone']})).newPage();
 try{await page.goto(U+'/call');const t0=Date.now();await page.click('#call');
  await page.getByText('Connected').waitFor({timeout:60000});console.log('  (connected after '+((Date.now()-t0)/1000).toFixed(1)+' s)');
  await page.locator('#links').waitFor({state:'visible',timeout:30000});
  const vendor=(await page.getAttribute('#vendor','href')).split('access=')[1],mei=(await page.getAttribute('#mei','href')).split('access=')[1];
  try{await page.waitForFunction(()=>document.getElementById('call').disabled===false,null,{timeout:150000})} // call over
  catch{console.log('  (call did not end by itself; hanging up)');await page.click('#hang').catch(()=>{});await sleep(3000)}
  return {vendor,mei}}finally{await b.close()}}

const s1=await callerCall('Caller corrects serial, confirms, asks status (en)','Daniel',
 '[[slnc 25000]] Hi, our walk-in chiller is getting warm during lunch service. [[slnc 9000]] Eight, eight, zero, one. [[slnc 7000]] No, sorry, it is eight, eight, zero, seven. [[slnc 7000]] Yes, that is correct. [[slnc 15000]] So is anyone coming or not? [[slnc 9000]] Okay, goodbye. [[slnc 12000]]');
let v=(await api('/api/case',s1.vendor)).state;
check(v?.reported,'fault reported');check(v?.serial==='COLD-8807','serial COLD-8807 recorded (got '+v?.serial+')');check(!!v?.coverage,'warranty coverage recorded');

const s2=await callerCall('Caller hedges on the readback (en)','Daniel',
 '[[slnc 25000]] My walk-in chiller is warm. [[slnc 9000]] Eight, eight, zero, seven. [[slnc 7000]] Yes, but let me double check the label first. [[slnc 9000]] Goodbye. [[slnc 12000]]');
v=(await api('/api/case',s2.vendor)).state;check(v?.reported,'fault reported');check(!v?.serial,'hedged "yes, but..." recorded no serial (got '+v?.serial+')');

// Technician: Mei goes on duty in her own browser, the desk offers and rings, Mei hedges then accepts.
console.log('\nTechnician: conditional accept refused, then "I accept", part available');
const mb=await browser(wav('mei','Daniel','[[slnc 20000]] I accept, but only tomorrow. [[slnc 8000]] I accept. [[slnc 12000]] Part available. [[slnc 7000]] Goodbye. [[slnc 10000]]'));
try{const page=await (await mb.newContext({permissions:['microphone']})).newPage();await page.goto(U+'/tech#access='+s1.mei);await page.click('#duty');
 await page.locator('#status',{hasText:'Waiting for the desk'}).waitFor({timeout:30000});
 const st=(await api('/api/case',s1.vendor)).state;
 check((await api('/api/event',s1.vendor,{id:'e2e-offer-'+Date.now(),type:'offer',data:{tech:'mei',slot:'tonight'},expectedRev:st.rev})).status===200,'desk offered Mei');
 const ring=await api('/api/call-technician',s1.vendor,{tech:'mei',via:'browser'});check(ring.status===200,'desk rang Mei in browser ('+ring.status+(ring.error?' '+ring.error:'')+')');
 await page.locator('#answer').waitFor({state:'visible',timeout:30000});await page.click('#answer');
 await page.getByText(/Call ended|The desk hung up/).waitFor({timeout:150000});
}finally{await mb.close()}
v=(await api('/api/case',s1.vendor)).state;
check(v?.offer?.status==='accepted','offer accepted (got '+v?.offer?.status+')');check(v?.part?.available===true,'part recorded available (got '+JSON.stringify(v?.part)+')');
const ev=(await api('/api/case',s1.vendor)).events||[];check(ev.some(e=>e.actor==='technician:mei'&&/accept/i.test(e.note)),'acceptance attributed to Mei, not the desk');
// Malay: opt-in, since ConversationRelay transcribes en-US by default (known limitation).
if(process.env.E2E_MALAY==='1'){const s3=await callerCall('Caller speaks Malay','Amira',
 '[[slnc 25000]] Chiller kami tak sejuk. [[slnc 9000]] Lapan, lapan, kosong, tujuh. [[slnc 7000]] Ya, betul. [[slnc 15000]] Terima kasih, bye. [[slnc 12000]]');
v=(await api('/api/case',s3.vendor)).state;check(v?.serial==='COLD-8807','Malay readback confirmed, serial recorded (got '+v?.serial+')');}
console.log('\n'+(failed?failed+' check(s) FAILED':'All checks passed')+'. Vendor desk for the main case: '+U+'/desk#access='+s1.vendor);process.exit(failed?1:0);
