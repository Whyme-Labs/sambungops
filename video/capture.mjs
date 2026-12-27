// Captures the raw material for the demo video from the LIVE deployment: real Twilio calls driven by synthetic
// voices (macOS `say` as the browser microphone), screen recordings of the real pages, a dual-channel Twilio
// recording of each call (agent's real voice), and a timeline of what happened when.
// Output: video/public/capture/{<scene>-<page>.webm-<track>.webm, timeline.json}. Costs ~US$0.07 per call-minute.
// Usage: node video/capture.mjs [scene,...]   scenes: core tech ms zh es quote  
import {execFileSync} from 'node:child_process';import {readFileSync,writeFileSync,mkdirSync,renameSync,existsSync} from 'node:fs';
import {join,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {chromium} from '../node_modules/playwright-core/index.mjs';
const here=dirname(fileURLToPath(import.meta.url)),OUT=join(here,'public/capture');mkdirSync(OUT,{recursive:true});
const U='https://sambungops.swmengappdev.workers.dev',CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const MICS=new Set(['nego']);
const TL=existsSync(join(OUT,'timeline.json'))?JSON.parse(readFileSync(join(OUT,'timeline.json'))):{};
const save=()=>writeFileSync(join(OUT,'timeline.json'),JSON.stringify(TL,null,1));

// Faint noise under the speech so WebRTC keeps sending audio (Twilio drops silent callers after ~20 s, alert 32014).
function wav(name,voice,script){const f=join(OUT,'mic-'+name+'.wav');execFileSync('say',['-v',voice,'-o',f,'--file-format=WAVE','--data-format=LEI16@48000',script]);
 const b=readFileSync(f),d=b.indexOf('data')+8;for(let i=d;i+1<b.length;i+=2)b.writeInt16LE(Math.max(-32768,Math.min(32767,b.readInt16LE(i)+Math.round((Math.random()-.5)*120))),i);writeFileSync(f,b);return f}
const launch=audio=>chromium.launch({executablePath:CHROME,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',...(audio?['--use-file-for-fake-audio-capture='+audio+'%noloop']:[]),'--autoplay-policy=no-user-gesture-required']});
// Each page is recorded at 2x for crisp zooms. ev() logs absolute ms; the edit subtracts each video's t0.
// Playwright's screencast ignores deviceScaleFactor, so render at 2x with CSS zoom on a 2x viewport instead.
// Call audio is recorded inside the page: the remote WebRTC track (the agent's real Twilio voice) and the local
// mic, each by its own MediaRecorder on the page clock. (Twilio's REST recording of a ConversationRelay call keeps only the greeting.)
const TAP=()=>{const recs=window.__recs=[];const start=(stream,kind)=>{if(recs.some(r=>r.kind===kind))return;const mr=new MediaRecorder(stream,{mimeType:'audio/webm;codecs=opus'});const r={kind,mr,chunks:[],t0:0};mr.ondataavailable=e=>e.data.size&&r.chunks.push(e.data);mr.onstart=()=>{r.t0=Date.now()};mr.start(500);recs.push(r)};
 const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async c=>{const st=await gum(c);if(c?.audio)start(st,'local');return st};
 const PC=window.RTCPeerConnection;window.RTCPeerConnection=function(...a){const pc=new PC(...a);pc.addEventListener('track',e=>{if(e.track.kind==='audio'){window.__remote=e.streams[0]||new MediaStream([e.track]);start(window.__remote,'remote')}});return pc};window.RTCPeerConnection.prototype=PC.prototype;
 window.__dump=()=>Promise.all(recs.map(r=>new Promise(res=>{r.mr.onstop=async()=>{const u=new Uint8Array(await new Blob(r.chunks).arrayBuffer());let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));res({kind:r.kind,t0:r.t0,b64:btoa(s)})};r.mr.state==='inactive'?r.mr.onstop():r.mr.stop()})))};
async function dumpAudio(p){const out=await p.evaluate(()=>window.__dump?.()||[]);TL[p._scene].audio=TL[p._scene].audio||{};for(const a of out){const f=p._scene+'-'+p._name+'-'+a.kind+'.webm';writeFileSync(join(OUT,f),Buffer.from(a.b64,'base64'));TL[p._scene].audio[p._name+'-'+a.kind]={file:'capture/'+f,t0:a.t0}}console.log('  audio tracks: '+out.map(a=>a.kind).join(','))}
async function page(b,scene,name,{w,h,locale='en-US'}){const ctx=await b.newContext({viewport:{width:w*2,height:h*2},locale,permissions:['microphone'],recordVideo:{dir:join(OUT,'tmp'),size:{width:w*2,height:h*2}},bypassCSP:true});
 // Media queries still see the 2x width, so phone-sized pages get the site's own <=740px rules applied unconditionally.
 const phone=w<=740?[...readFileSync(join(here,'../public/style.css'),'utf8').matchAll(/@media\(max-width:740px\)\{((?:[^{}]*\{[^}]*\})*)\}/g)].map(m=>m[1]).join(''):'';
 await ctx.addInitScript(css=>{document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.zoom='2';const st=document.createElement('style');st.textContent=css;document.head.append(st)})},phone);
 if(MICS.has(scene)&&(name==='call'||name.startsWith('tech')))await ctx.addInitScript(MIC);
 if(name==='call'||name.startsWith('tech'))await ctx.addInitScript(TAP);
 const p=await ctx.newPage();TL[scene].videos[name]={t0:Date.now(),w,h};p._name=name;p._scene=scene;p._ctx=ctx;return p}
async function finish(p){const v=p.video();await p._ctx.close();const f=join(OUT,p._scene+'-'+p._name+'.webm');renameSync(await v.path(),f);TL[p._scene].videos[p._name].file='capture/'+p._scene+'-'+p._name+'.webm'}
const ev=(scene,type,data={})=>{TL[scene].events.push({t:Date.now(),type,...data});console.log('  '+type+' '+JSON.stringify(data).slice(0,120))};
// Bounding boxes (CSS px) of the cards on a page, for annotations pinned to real UI.
const boxes=p=>p.evaluate(()=>[...document.querySelectorAll('section.card,#status,#lines,#phase,button:not([hidden])')].map(e=>{const r=e.getBoundingClientRect();return {sel:e.id?'#'+e.id:e.tagName.toLowerCase(),text:(e.querySelector('h2')?.textContent||e.textContent||'').trim().slice(0,60),x:r.x,y:r.y,w:r.width,h:r.height}}).filter(b=>b.w>0));
const api=(p,tok,body)=>fetch(U+p,{method:body?'POST':'GET',headers:{authorization:'Bearer '+tok,'content-type':'application/json'},body:body&&JSON.stringify(body)}).then(r=>r.json());

// Watch the case: every revision change is logged with the desk's state.
function watch(scene,tok){let rev=-1,on=true;(async()=>{while(on){try{const v=await api('/api/case',tok);if(v.state&&v.state.rev!==rev){rev=v.state.rev;const s=v.state;ev(scene,'state',{rev,serial:s.serial,coverage:s.coverage?.label,offer:s.offer?.status,tech:s.offer?.tech,part:s.part?.available,escalation:s.escalation,note:v.events?.at(-1)?.note})}}catch{}await sleep(400)}})();return ()=>{on=false}}

// A caller scene: /call page (phone-sized) + the vendor desk for that case, side by side in the edit.
async function caller(scene,voice,script,locale='en-US'){
 TL[scene]={videos:{},events:[]};const cb=await launch(wav(scene,voice,script)),db=await launch();
 const call=await page(cb,scene,'call',{w:430,h:900,locale});
 for(let i=0;;i++){await call.goto(U+'/call');await call.waitForTimeout(800);ev(scene,'click-call');await call.click('#call');
  const st=call.locator('#status',{hasText:/Too many demo calls|call limit|Connecting|Connected|failed|unavailable/});await st.waitFor({timeout:30000});const t=await st.textContent();
  if(/call limit|unavailable|failed/.test(t))throw Error(t);if(!/Too many/.test(t))break;console.log('  (per-IP limit; waiting 60 s)');await sleep(60000)}
 await call.getByText('Connected').waitFor({timeout:60000});ev(scene,'connected');
 if(!await call.locator('#links').waitFor({state:'visible',timeout:45000}).then(()=>1,()=>0)){await call.waitForFunction(()=>document.getElementById('call').disabled===false,null,{timeout:150000}).catch(()=>{});await dumpAudio(call);save();throw Error('case never opened (opening line missed?)')}
 const vendor=(await call.getAttribute('#vendor','href')).split('access=')[1],customer=(await call.getAttribute('#customer','href')).split('access=')[1],mei=(await call.getAttribute('#mei','href')).split('access=')[1];
 TL[scene].links={vendor,customer,mei};
 const desk=await page(db,scene,'desk',{w:1280,h:800});await desk.goto(U+'/desk#access='+vendor);await desk.waitForTimeout(1500);
 TL[scene].boxes={call:await boxes(call),desk:await boxes(desk)};const stop=watch(scene,vendor);
 await call.waitForFunction(()=>document.getElementById('call').disabled===false,null,{timeout:180000}).catch(()=>call.click('#hang'));ev(scene,'ended');
 await desk.waitForTimeout(4000);TL[scene].boxesEnd={call:await boxes(call),desk:await boxes(desk)};stop();
 await dumpAudio(call);await finish(call);await finish(desk);await cb.close();await db.close();save();return {vendor,customer,mei}}

// Neural voices (Deepgram Aura-2 on Workers AI) spoken on cue: a page's microphone is a WebAudio stream that plays a
// clip when the script says so, with faint noise underneath. Turn-taking follows the agent's real audio: wait until it
// has spoken and then been quiet. Clips are cached in public/capture/voice-*.wav.
const MIC=()=>{const ac=new AudioContext({sampleRate:48000}),dest=ac.createMediaStreamDestination();
 const nb=ac.createBuffer(1,96000,48000),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=(Math.random()-.5)*.004;const n=ac.createBufferSource();n.buffer=nb;n.loop=true;n.connect(dest);n.start();
 window.__speak=async b64=>{await ac.resume();const buf=await ac.decodeAudioData(Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer);const src=ac.createBufferSource();src.buffer=buf;src.connect(dest);src.start();await new Promise(r=>src.onended=r)};
 // Agent speech detector on the remote track (set by TAP): resolves once it has spoken and then been quiet.
 window.__agentDone=(quiet,max)=>new Promise(res=>{const r=window.__remote;if(!r)return res('no-remote');const an=ac.createAnalyser();ac.createMediaStreamSource(r).connect(an);const d=new Float32Array(2048);let heard=0,last=0;const t0=Date.now();
  const iv=setInterval(()=>{an.getFloatTimeDomainData(d);let e=0;for(const x of d)e+=x*x;const loud=Math.sqrt(e/d.length)>.01,now=Date.now();if(loud){heard=heard||now;last=now}
   if(heard&&now-last>quiet||now-t0>max){clearInterval(iv);an.disconnect();res(heard?'done':'timeout')}},100)});
 navigator.mediaDevices.getUserMedia=async c=>new MediaStream(c?.audio?[dest.stream.getAudioTracks()[0].clone()]:[])};
let CF;
async function aura(speaker,text){const f=join(OUT,'voice-'+speaker+'-'+Buffer.from(text).toString('base64url').slice(0,40)+'.wav');
 if(!existsSync(f)){CF??=execFileSync('npx',['wrangler','auth','token'],{cwd:join(here,'..'),encoding:'utf8'}).trim().split('\n').at(-1);
  const r=await fetch('https://api.cloudflare.com/client/v4/accounts/1e0170aaabc90ecf5f466128d1f0466a/ai/run/@cf/deepgram/aura-2-en',{method:'POST',headers:{authorization:'Bearer '+CF,'content-type':'application/json'},body:JSON.stringify({text,speaker,encoding:'linear16',container:'wav',sample_rate:48000})});
  if(!r.ok)throw Error('aura '+r.status+' '+await r.text());writeFileSync(f,Buffer.from(await r.arrayBuffer()))}
 return readFileSync(f).toString('base64')}
const agentDone=(p,quiet=1600,max=60000)=>p.evaluate(([q,m])=>window.__agentDone(q,m),[quiet,max]);
async function line(p,scene,who,speaker,text){const b64=await aura(speaker,text);ev(scene,'say',{who,text});await p.evaluate(b=>window.__speak(b),b64)}
async function until(tok,test,ms=180000){const t0=Date.now();for(;;){const v=await api('/api/case',tok);if(v.state&&test(v.state))return v.state;if(Date.now()-t0>ms)throw Error('timed out waiting for case state');await sleep(700)}}

const scenes=(process.argv[2]||'core,tech,ms,zh,es,quote').split(',');
if(scenes.includes('core')){console.log('core');await caller('core','Daniel','[[slnc 16000]] Hi, our walk-in chiller is getting warm during lunch service. [[slnc 11500]] Eight, eight, zero, one. [[slnc 8500]] No, sorry, it is eight, eight, zero, seven. [[slnc 11500]] Maybe. Let me double check the label. [[slnc 10500]] Yes, that is correct. [[slnc 19000]] So is anyone coming or not? [[slnc 15000]] Okay, goodbye. [[slnc 9000]]')}
if(scenes.includes('tech')){console.log('tech');const L=TL.core.links;TL.tech={videos:{},events:[],links:L};
 const mb=await launch(wav('tech','Karen','[[slnc 21000]] I accept, but only tomorrow. [[slnc 11000]] I accept. [[slnc 12000]] The part is not available. [[slnc 12000]] Goodbye. [[slnc 8000]]')),db=await launch();
 const mei=await page(mb,'tech','tech',{w:430,h:900}),desk=await page(db,'tech','desk',{w:1280,h:800});
 await mei.goto(U+'/tech#access='+L.mei);await desk.goto(U+'/desk#access='+L.vendor);await desk.waitForTimeout(1500);const stop=watch('tech',L.vendor);
 ev('tech','click-duty');await mei.click('#duty');await mei.locator('#status',{hasText:'Waiting for the desk'}).waitFor({timeout:30000});
 // Operator actions live in a collapsed panel on the desk; open it on camera.
 const ops=desk.locator('details.controls:not(.card)');if(await ops.count()&&!(await ops.evaluate(e=>e.open)))await desk.locator('details.controls:not(.card) > summary').click();
 await desk.waitForTimeout(1200);TL.tech.boxes={desk:await boxes(desk),tech:await boxes(mei)};
 if(await desk.locator('button[data-a="offer2"]').count()){ev('tech','click-offer');await desk.locator('button[data-a="offer2"]').click();await desk.waitForTimeout(2500)}
 ev('tech','click-ring');await desk.locator('button[data-a="ring"]').click();
 await mei.locator('#answer').waitFor({state:'visible',timeout:30000});await mei.waitForTimeout(1500);ev('tech','click-answer');await mei.click('#answer');
 await mei.getByText(/Call ended|The desk hung up|Waiting for the desk/).waitFor({timeout:150000}).catch(()=>{});ev('tech','ended');
 await desk.waitForTimeout(4000);TL.tech.boxesEnd={desk:await boxes(desk),tech:await boxes(mei)};stop();
 // The customer's own view of what is confirmed.
 const cust=await page(db,'tech','customer',{w:430,h:900});await cust.goto(U+'/desk#access='+L.customer);await cust.waitForTimeout(5000);TL.tech.boxes.customer=await boxes(cust);
 await dumpAudio(mei);await finish(mei);await finish(desk);await finish(cust);await mb.close();await db.close();save()}
if(scenes.includes('ms')){console.log('ms');await caller('ms','Amira','[[slnc 16000]] Chiller kami tak sejuk. [[slnc 12000]] Lapan lapan kosong tujuh. [[slnc 9500]] Ya, betul. [[slnc 19000]] Terima kasih, bye. [[slnc 10000]]')}
if(scenes.includes('zh')){console.log('zh');await caller('zh','Tingting','[[slnc 19000]] 我们的冷藏库不冷了。 [[slnc 12000]] 序列号是八八零七。 [[slnc 9500]] 对，没错。 [[slnc 19000]] 谢谢，再见。 [[slnc 10000]]','zh-CN')}
if(scenes.includes('es')){console.log('es');await caller('es','Paulina','[[slnc 16000]] Mi cámara frigorífica no enfría desde esta mañana. [[slnc 11000]] Ocho, ocho, cero, siete, por favor. [[slnc 14000]]')}
if(scenes.includes('quote')){console.log('quote');TL.quote={videos:{},events:[]};const b=await launch();const d=await page(b,'quote','desk',{w:1280,h:800});
 await d.goto(U+'/desk');await d.waitForTimeout(2500);TL.quote.boxes={start:await boxes(d)};ev('quote','click-jump');await d.locator('button[data-a="jump"]').click();
 await d.waitForTimeout(5000);TL.quote.boxes.after=await boxes(d);
 for(let y=0;y<4;y++){await d.mouse.wheel(0,500);await d.waitForTimeout(1800);ev('quote','scroll',{y})}
 TL.quote.boxes.end=await boxes(d);await finish(d);await b.close();save()}
// The negotiation, in one live call: the customer corrects the serial, then holds while the agent rings Mei (who can
// only do tomorrow), asks the customer whether to try someone for tonight, rings Iman (who accepts) and releases Mei.
// Needs the Worker secret SAMBUNG_AUTO_DISPATCH=browser for the duration of the capture.
if(scenes.includes('nego')){console.log('nego');const S='nego';TL[S]={videos:{},events:[]};const b=await launch();
 const C=(t)=>line(call,S,'customer','thalia',t),M=(t)=>line(mei,S,'mei','andromeda',t),I=(t)=>line(iman,S,'iman','arcas',t);
 const call=await page(b,S,'call',{w:430,h:900});
 for(;;){await call.goto(U+'/call');await call.waitForTimeout(800);ev(S,'click-call');await call.click('#call');
  const st=call.locator('#status',{hasText:/Too many demo calls|call limit|Connecting|Connected|failed|unavailable/});await st.waitFor({timeout:30000});const t=await st.textContent();
  if(/call limit|unavailable|failed/.test(t))throw Error(t);if(!/Too many/.test(t))break;console.log('  (per-IP limit; waiting 60 s)');await sleep(60000)}
 await call.getByText('Connected').waitFor({timeout:60000});ev(S,'connected');
 await call.locator('#links').waitFor({state:'visible',timeout:45000});
 const link=async id=>(await call.getAttribute('#'+id,'href')).split('access=')[1];const L={vendor:await link('vendor'),customer:await link('customer'),mei:await link('mei'),iman:await link('iman')};TL[S].links=L;
 const desk=await page(b,S,'desk',{w:1280,h:800}),mei=await page(b,S,'tech-mei',{w:430,h:900}),iman=await page(b,S,'tech-iman',{w:430,h:900});
 await desk.goto(U+'/desk#access='+L.vendor);await mei.goto(U+'/tech#access='+L.mei);await iman.goto(U+'/tech#access='+L.iman);
 for(const t of [mei,iman]){await t.click('#duty');await t.locator('#status',{hasText:'Waiting for the desk'}).waitFor({timeout:30000})}
 ev(S,'on-duty');const stop=watch(S,L.vendor);TL[S].boxes={call:await boxes(call),desk:await boxes(desk)};
 const answer=async t=>{await t.locator('#answer').waitFor({state:'visible',timeout:60000});await t.waitForTimeout(1200);ev(S,'answer',{who:t._name});await t.click('#answer');await agentDone(t,1800)};
 await agentDone(call);await C("Hi, our walk-in chiller is getting warm during the lunch service. The serial is eight, eight, zero, one.");
 await agentDone(call);await C("No, sorry. It's eight, eight, zero, seven.");
 await agentDone(call);await C("Yes, that's right.");
 await answer(mei);await M("I can't do tonight, sorry. I can do tomorrow morning.");
 await agentDone(mei);await M("I accept.");
 await agentDone(mei);await M("Yes, the part is in stock.");
 await agentDone(mei);await M("Goodbye.");
 await until(L.vendor,s=>s.offer?.status==='accepted');await agentDone(call,1800,40000);await C("Yes, please.");
 await answer(iman);await I("Yes, I accept the inspection.");
 await agentDone(iman);await I("Goodbye.");
 await until(L.vendor,s=>s.offer?.tech==='iman'&&s.offer.status==='accepted');await agentDone(call,1800,40000);
 TL[S].boxesMid={desk:await boxes(desk),mei:await boxes(mei)};await C("Great, thank you. Bye.");
 await call.waitForFunction(()=>document.getElementById('call').disabled===false,null,{timeout:60000}).catch(()=>call.click('#hang'));ev(S,'ended');
 await desk.waitForTimeout(4000);TL[S].boxesEnd={call:await boxes(call),desk:await boxes(desk),mei:await boxes(mei)};stop();
 // Close every page at once: a page waiting its turn keeps recording, and the 2x desk encoder falls behind real time.
 for(const p of [call,mei,iman])await dumpAudio(p);save();await Promise.all([call,desk,mei,iman].map(finish));save();await b.close()}
save();console.log('done');
