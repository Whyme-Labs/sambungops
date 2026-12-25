import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {Store} from './store.mjs';
import {profiles,Refusal} from './engine.mjs';
import {accept} from './ws.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
// ponytail: in-memory tickets, single process only; move to the DB if the relay is scaled out.
const tickets=new Map();
// ponytail: in-memory call guards (one in-flight per offer, per-tech cooldown, per-run cap); persist if multi-process.
const inflight=new Set(),lastCall=new Map(),COOLDOWN=60000,MAX_CALLS=Number(process.env.SAMBUNG_MAX_CALLS||20);let callCount=0;
const DESK=process.env.SAMBUNG_DESK_SECRET||'';const same=(a,b)=>{a=Buffer.from(a);b=Buffer.from(String(b||''));return a.length===b.length&&timingSafeEqual(a,b)};
const sweepTickets=()=>{for(const [k,x] of tickets)if(x.exp<Date.now()){tickets.delete(k);if(x.reserved)live--}};
const takeTicket=t=>{sweepTickets();const v=tickets.get(t);tickets.delete(t);return v||null};
import {CallSession,TechnicianCallSession,placeCall,validSignature,twiml,claudeInterpreter,interpret,voiceToken} from './relay.mjs';
// Browser calls: anyone with the page can call, so spend is capped by tokens per IP, tokens per run,
// concurrent live calls and call length. ponytail: in-memory, single process.
const WEB_MAX=Number(process.env.SAMBUNG_MAX_WEB_CALLS||30),LIVE_MAX=Number(process.env.SAMBUNG_MAX_LIVE_CALLS||3),CALL_MAX_MS=5*60000,IP_MAX=3,IP_WINDOW=600000;
let webCount=0,live=0,ringCount=0;const ringHits=new Map();const webSessions=new Map(),ipHits=new Map();
// A technician's browser identity is scoped to one case, so only that case's technician link can receive its calls.
const techIdentity=(caseId,tech)=>'tech-'+caseId+'-'+tech;
const BUSY='<?xml version="1.0" encoding="UTF-8"?><Response><Say>All SambungOps demo lines are busy. Please try again in a few minutes.</Say><Hangup/></Response>';
// Outbound legs: single-use, bound to the CallSid Twilio returned. No bearer token ever goes in a URL.
const legs=new Map();
const TOKEN=process.env.TWILIO_AUTH_TOKEN,PUBLIC=(process.env.PUBLIC_URL||'').replace(/\/$/,''),UNSIGNED=process.env.SAMBUNG_UNSIGNED_DEV==='1';
const interp=process.env.ANTHROPIC_API_KEY?claudeInterpreter(process.env.ANTHROPIC_API_KEY):interpret;
const signed=(url,params,sig)=>UNSIGNED||(!!TOKEN&&!!PUBLIC&&validSignature(TOKEN,url,params,sig));
const here=new URL('../',import.meta.url);mkdirSync(new URL('data/',here),{recursive:true});
const store=new Store(process.env.SAMBUNG_DB||new URL('data/demo.sqlite',here).pathname);
const asset={'/':['public/index.html','text/html'],'/style.css':['public/style.css','text/css'],'/ui.mjs':['public/ui.mjs','text/javascript'],'/src/demo.mjs':['src/demo.mjs','text/javascript'],'/src/voice.mjs':['src/voice.mjs','text/javascript'],'/src/engine.mjs':['src/engine.mjs','text/javascript']};
const CSP="default-src 'self'; object-src 'none'; frame-ancestors 'none'";
// The call page alone may reach Twilio's voice endpoints and media.
const CALL_CSP="default-src 'self'; connect-src 'self' https://*.twilio.com wss://*.twilio.com; media-src 'self' blob: https://*.twilio.com https://*.twiliocdn.com; object-src 'none'; frame-ancestors 'none'";
const asset2={'/call':['public/call.html','text/html',CALL_CSP],'/call.mjs':['public/call.mjs','text/javascript',CSP],'/tech':['public/tech.html','text/html',CALL_CSP],'/tech.mjs':['public/tech.mjs','text/javascript',CSP],'/vendor/twilio.min.js':['node_modules/@twilio/voice-sdk/dist/twilio.min.js','text/javascript',CSP]};
const server=http.createServer(async (req,res)=>{const send=(code,v,mime='application/json',csp=CSP)=>{res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':csp});res.end(mime==='application/json'?JSON.stringify(v):v)};
try{const p=req.url.split('?')[0];if(req.method==='GET'&&Object.hasOwn(asset,p)){const [f,m]=asset[p];return send(200,readFileSync(new URL(f,here)),m)}
if(req.method==='GET'&&Object.hasOwn(asset2,p)){const [f,m,c]=asset2[p];return send(200,readFileSync(new URL(f,here)),m,c)}
const body=async()=>{if(req.headers['content-type']!=='application/json')throw new Refusal('CONTENT','JSON requests only.',415);let text='';for await(const part of req){text+=part;if(text.length>8192)throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}try{return JSON.parse(text)}catch{throw new Refusal('BAD_JSON','Invalid JSON.',400)}};
if(req.method==='POST'&&p==='/api/voice-token'){const env=process.env;await body();
 const site=req.headers['sec-fetch-site'],origin=req.headers.origin;
 if((site&&site!=='same-origin')||(origin&&origin!==(PUBLIC||'http://'+req.headers.host)))throw new Refusal('ORIGIN','Request this from the SambungOps call page.',403);
 if(!env.TWILIO_ACCOUNT_SID||!env.TWILIO_API_KEY||!env.TWILIO_API_SECRET||!env.TWIML_APP_SID)throw new Refusal('NOT_CONFIGURED','Browser calling is not configured.',503);
 const ip=String(req.headers['cf-connecting-ip']||req.socket.remoteAddress),now=Date.now(),hits=(ipHits.get(ip)||[]).filter(t=>now-t<IP_WINDOW);
 if(hits.length>=IP_MAX)throw new Refusal('RATE','Too many demo calls from this network. Try again in a few minutes.',429);
 if(webCount>=WEB_MAX)throw new Refusal('CALL_CAP','The demo line has reached its call limit for today.',429);
 hits.push(now);ipHits.set(ip,hits);webCount++;
 for(const [k,x] of webSessions)if(x.exp<now)webSessions.delete(k);
 const session=randomBytes(16).toString('hex');webSessions.set(session,{exp:now+900000,links:null,used:false});
 return send(200,{session,token:voiceToken({accountSid:env.TWILIO_ACCOUNT_SID,keySid:env.TWILIO_API_KEY,keySecret:env.TWILIO_API_SECRET,appSid:env.TWIML_APP_SID,identity:'web-'+session.slice(0,12),ttl:120})})}
if(req.method==='POST'&&p==='/api/tech-voice-token'){const env=process.env;await body();
 const ctx=store.auth((req.headers.authorization||'').replace(/^Bearer /,''));if(!ctx.role.startsWith('technician:'))throw new Refusal('ROLE','Technician link required.',403);
 if(!env.TWILIO_ACCOUNT_SID||!env.TWILIO_API_KEY||!env.TWILIO_API_SECRET)throw new Refusal('NOT_CONFIGURED','Browser calling is not configured.',503);
 // ponytail: 1-hour receive-only token, no refresh; the page asks to go on duty again after that.
 return send(200,{token:voiceToken({accountSid:env.TWILIO_ACCOUNT_SID,keySid:env.TWILIO_API_KEY,keySecret:env.TWILIO_API_SECRET,identity:techIdentity(ctx.id,ctx.role.split(':')[1]),incoming:true,ttl:3600})})}
if(req.method==='GET'&&p==='/api/web-call'){const v=webSessions.get(new URLSearchParams(req.url.split('?')[1]).get('session')||'');
 if(!v||v.exp<Date.now())throw new Refusal('NOT_FOUND','Unknown call session.',404);
 return send(v.links?200:202,v.links?{caseId:v.caseId,vendor:v.links.vendor,customer:v.links.customer,iman:v.links['technician:iman'],mei:v.links['technician:mei']}:{pending:true})}
if(req.method==='POST'&&p==='/api/demo'){const b=await body();return send(201,store.create(b.profile??'cold'))}
if(req.method==='POST'&&p==='/twilio/voice'){let text='';for await(const part of req){text+=part;if(text.length>16384)throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}const params=Object.fromEntries(new URLSearchParams(text));if(!signed(PUBLIC+req.url,params,req.headers['x-twilio-signature']))throw new Refusal('SIGNATURE','Invalid Twilio signature.',403);let leg=null,legBrowser=false;const legId=new URLSearchParams(req.url.split('?')[1]).get('leg');if(legId){const v=legs.get(legId);legs.delete(legId);if(!v||v.exp<Date.now()||!v.callSid||v.callSid!==params.CallSid)throw new Refusal('LEG','Unknown or expired outbound call.',403);leg=v.ctx;legBrowser=!!v.browser}
const busy=()=>{res.writeHead(200,{'Content-Type':'text/xml','Cache-Control':'no-store'});return res.end(BUSY)};
// Browser calls must present an unused session from /api/voice-token: one token, one call.
let session=null;if(String(params.From||'').startsWith('client:')){const w=webSessions.get(params.session);if(!w||w.used||w.exp<Date.now()||params.From!=='client:web-'+params.session.slice(0,12))return busy();w.used=true;session=params.session}
// Reserve an anonymous-call slot now (released when the ticket expires or the call's socket closes); technician legs are bounded by MAX_CALLS instead.
const anon=!leg||legBrowser;sweepTickets();if(anon){if(live>=LIVE_MAX)return busy();live++}
const ticket=randomBytes(18).toString('hex');tickets.set(ticket,{callSid:params.CallSid,leg,session,reserved:anon,exp:Date.now()+60000});res.writeHead(200,{'Content-Type':'text/xml','Cache-Control':'no-store'});return res.end(twiml((PUBLIC||'http://'+req.headers.host).replace(/^http/,'ws')+'/twilio/relay?ticket='+ticket,leg?null:undefined))}
if(req.method==='POST'&&p==='/api/call-technician'){const ctx=store.auth((req.headers.authorization||'').replace(/^Bearer /,''));if(ctx.role!=='vendor')throw new Refusal('ROLE','Vendor authorization required.',403);
 const {tech,via}=await body();const browser=via==='browser';
 // Phone calls cost real money and reach real people, so they also need the operator's desk secret.
 // Browser legs only ring this case's own technician page, under the same per-run caps.
 // Browser rings are anonymous demo traffic: same-origin only, per-IP limited, and counted apart from phone calls
 // so they can never use up the operator's phone cap or cooldowns.
 if(browser){const site=req.headers['sec-fetch-site'],origin=req.headers.origin;
  if((site&&site!=='same-origin')||(origin&&origin!==(PUBLIC||'http://'+req.headers.host)))throw new Refusal('ORIGIN','Ring technicians from the SambungOps desk.',403);
  const ip=String(req.headers['cf-connecting-ip']||req.socket.remoteAddress),now=Date.now(),hits=(ringHits.get(ip)||[]).filter(t=>now-t<IP_WINDOW);
  if(hits.length>=5)throw new Refusal('RATE','Too many rings from this network. Try again in a few minutes.',429);hits.push(now);ringHits.set(ip,hits)}
 if(!browser){if(!DESK)throw new Refusal('NOT_CONFIGURED','Outbound calling is not configured. Nothing was recorded.',503);
 if(!same(DESK,req.headers['x-desk-secret']))throw new Refusal('DESK_SECRET','Operator desk secret required to place calls.',403)}
 const s=store.state(ctx);
 if(s.offer?.tech!==tech||s.offer.status!=='pending')throw new Refusal('NO_OFFER','No pending offer for that technician.',422);
 const env=process.env,to=browser?'client:'+techIdentity(ctx.id,tech):env['TECH_PHONE_'+String(tech).toUpperCase()];if(!env.TWILIO_ACCOUNT_SID||!TOKEN||!env.TWILIO_FROM_NUMBER||!PUBLIC||!to)throw new Refusal('NOT_CONFIGURED','Outbound calling is not configured. Nothing was recorded.',503);
 const key=ctx.tenant+'/'+ctx.id+'/'+s.offer.no,coolKey=browser?ctx.tenant+'/'+ctx.id+'/'+tech:tech,last=lastCall.get(coolKey)||0;
 if(inflight.has(key))throw new Refusal('CALL_IN_PROGRESS','A call for this offer is already being placed.',409);
 if(Date.now()-last<COOLDOWN)throw new Refusal('COOLDOWN','This technician was called moments ago.',429);
 if(browser?ringCount>=WEB_MAX:callCount>=MAX_CALLS)throw new Refusal('CALL_CAP','Outbound call limit for this server run reached.',429);
 inflight.add(key);lastCall.set(coolKey,Date.now());if(browser)ringCount++;else callCount++;
 const legId=randomBytes(18).toString('hex');for(const [k,x] of legs)if(x.exp<Date.now())legs.delete(k);
 // ponytail: a webhook that beats the Calls API response (callSid not yet stored) is refused; retry-safe since nothing is recorded.
 legs.set(legId,{ctx:{tenant:ctx.tenant,id:ctx.id,role:'technician:'+tech},browser,exp:Date.now()+600000});
 try{const callSid=await placeCall({sid:env.TWILIO_ACCOUNT_SID,token:TOKEN,from:env.TWILIO_FROM_NUMBER,to,url:PUBLIC+'/twilio/voice?leg='+legId,base:env.TWILIO_API_BASE||undefined});legs.get(legId).callSid=callSid;return send(200,{callSid,status:'calling',offerNo:s.offer.no})}catch(e){legs.delete(legId);throw e}finally{inflight.delete(key)}}
if(p==='/api/case'&&req.method==='GET'){return send(200,store.view(store.auth((req.headers.authorization||'').replace(/^Bearer /,''))))}
if(p==='/api/event'&&req.method==='POST'){const ctx=store.auth((req.headers.authorization||'').replace(/^Bearer /,''));const applied=store.apply(ctx,await body());return send(200,{...applied,view:store.view(ctx)})}
send(404,{error:'Not found'})}catch(e){if(!(e instanceof Refusal))console.error(e);send(e.status||500,{code:e.code||'INTERNAL',error:e.status?e.message:'Request failed.'})}});
server.on('upgrade',(req,socket)=>{socket.on('error',()=>socket.destroy());const [p,q]=req.url.split('?');const ticket=p==='/twilio/relay'&&signed(PUBLIC.replace(/^http/,'ws')+req.url,{},req.headers['x-twilio-signature'])&&takeTicket(new URLSearchParams(q).get('ticket'));if(!ticket){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
 const call=ticket.leg?new TechnicianCallSession(store,ticket.leg):new CallSession(store,{interpret:interp});let chain=Promise.resolve();
 let limit;socket.on('close',()=>{if(ticket.reserved)live--;clearTimeout(limit)});
 const peer=accept(req,socket,text=>{chain=chain.then(async()=>{let msg;try{msg=JSON.parse(text)}catch{return}if(msg.type==='setup'&&!call.callSid&&msg.callSid!==ticket.callSid){peer.close();return}const out=await call.handle(msg);if(msg.type==='setup'&&ticket.session&&call.links){const w=webSessions.get(ticket.session);if(w){w.links=call.links;w.caseId=call.caseId}}if(msg.type==='setup')console.log('Call '+call.callSid+' -> case '+call.caseId+(process.env.SAMBUNG_PRINT_LINKS==='1'&&call.links?' vendor desk: /#access='+call.links.vendor:''));for(const m of out){peer.send(m);if(m.type==='end')setTimeout(()=>peer.close(),5000)}}).catch(e=>{console.error(e);peer?.send({type:'text',token:'Sorry, the service desk had a problem. Nothing new was confirmed. A person will call you back.',last:true})})});
 if(peer)limit=setTimeout(()=>{peer.send({type:'text',token:'This demo call has reached its time limit. Goodbye.',last:true});peer.send({type:'end'});setTimeout(()=>peer.close(),4000)},CALL_MAX_MS)});
server.listen(Number(process.env.PORT||4178),'127.0.0.1',()=>console.log('SambungOps demo: http://127.0.0.1:'+server.address().port));
