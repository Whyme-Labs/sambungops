// HTTP API, Twilio webhooks and the ConversationRelay socket, shared by Node (server.mjs) and the
// Cloudflare Durable Object (worker.mjs). Static files are served by each runtime, not here.
import {Refusal} from './engine.mjs';
import {randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {CallSession,TechnicianCallSession,placeCall,validSignature,twiml,claudeInterpreter,clefInterpreter,clefTechInterpreter,interpret,techIntent,voiceToken} from './relay.mjs';
import {t as phrase,langOf,staffLang} from './speech.mjs';
// <Reject> declines before answering, so a capped dial-in costs nothing.
const REJECT='<?xml version="1.0" encoding="UTF-8"?><Response><Reject reason="busy"/></Response>';
const BUSY='<?xml version="1.0" encoding="UTF-8"?><Response><Say>All SambungOps demo lines are busy. Please try again in a few minutes.</Say><Hangup/></Response>';
export const CSP="default-src 'self'; object-src 'none'; frame-ancestors 'none'";
// The call and technician pages alone may reach Twilio's voice endpoints and media.
export const CALL_CSP="default-src 'self'; connect-src 'self' https://*.twilio.com wss://*.twilio.com; media-src 'self' blob: https://*.twilio.com https://*.twiliocdn.com; object-src 'none'; frame-ancestors 'none'";
const same=(a,b)=>{a=Buffer.from(a);b=Buffer.from(String(b||''));return a.length===b.length&&timingSafeEqual(a,b)};
// A technician's browser identity is scoped to one case, so only that case's technician link can receive its calls.
const techIdentity=(caseId,tech)=>'tech-'+caseId+'-'+tech;

export function createApp(store,env,log=console){
 // ponytail: tickets, sessions, legs, per-IP windows and the live count are in memory: one Node process, or one
 // Durable Object instance. Daily spend caps are persisted in the store (Ledger.bump), so they survive restarts.
 const tickets=new Map(),legs=new Map(),webSessions=new Map(),ipHits=new Map(),ringHits=new Map(),inflight=new Set(),lastCall=new Map();
 const COOLDOWN=60000,MAX_CALLS=Number(env.SAMBUNG_MAX_CALLS||20),WEB_MAX=Number(env.SAMBUNG_MAX_WEB_CALLS||30),LIVE_MAX=Number(env.SAMBUNG_MAX_LIVE_CALLS||3),PHONE_MAX=Number(env.SAMBUNG_MAX_PHONE_CALLS||40),PER_CALLER=Number(env.SAMBUNG_MAX_PER_CALLER||5),CALL_MAX_MS=5*60000,IP_MAX=3,IP_WINDOW=600000;
 let live=0;
 const DESK=env.SAMBUNG_DESK_SECRET||'',TOKEN=env.TWILIO_AUTH_TOKEN,PUBLIC=(env.PUBLIC_URL||'').replace(/\/$/,''),UNSIGNED=env.SAMBUNG_UNSIGNED_DEV==='1';
 // Intent reading: Cloudflare Clef (Workers AI binding) > Claude (ANTHROPIC_API_KEY) > deterministic grammar. All fall back to the grammar.
 const clef=env.AI&&(input=>env.AI.run('@cf/cloudflare/clef',input).then(r=>r.answers));
 const interp=clef?clefInterpreter(clef):env.ANTHROPIC_API_KEY?claudeInterpreter(env.ANTHROPIC_API_KEY,env.SAMBUNG_MODEL||undefined):interpret;
 const techInterp=clef?clefTechInterpreter(clef):async t=>techIntent(t);
 const signed=(url,params,sig)=>UNSIGNED||(!!TOKEN&&!!PUBLIC&&validSignature(TOKEN,url,params,sig));
 const sweepTickets=()=>{for(const [k,x] of tickets)if(x.exp<Date.now()){tickets.delete(k);if(x.reserved)live--}};
 const takeTicket=t=>{sweepTickets();const v=tickets.get(t);tickets.delete(t);return v||null};
 const limited=(map,ip,max)=>{const now=Date.now(),hits=(map.get(ip)||[]).filter(t=>now-t<IP_WINDOW);if(hits.length>=max)return true;hits.push(now);map.set(ip,hits);return false};

 async function fetch(req,peerIp=''){
  const url=new URL(req.url),p=url.pathname,h=n=>req.headers.get(n);
  const send=(code,v,mime='application/json')=>new Response(mime==='application/json'?JSON.stringify(v):v,{status:code,headers:{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':CSP}});
  const xml=s=>new Response(s,{headers:{'Content-Type':'text/xml','Cache-Control':'no-store'}});
  const text=async max=>{if(Number(h('content-length'))>max)throw new Refusal('TOO_LARGE','Request exceeds limit.',413);if(!req.body)return '';
   const r=req.body.getReader(),d=new TextDecoder();let n=0,t='';for(;;){const {done,value}=await r.read();if(done)break;n+=value.byteLength;if(n>max){await r.cancel();throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}t+=d.decode(value,{stream:true})}return t+d.decode()};
  const body=async()=>{if(h('content-type')!=='application/json')throw new Refusal('CONTENT','JSON requests only.',415);const t=await text(8192);try{return JSON.parse(t)}catch{throw new Refusal('BAD_JSON','Invalid JSON.',400)}};
  const auth=()=>store.auth((h('authorization')||'').replace(/^Bearer /,''));
  const sameOrigin=()=>{const site=h('sec-fetch-site'),origin=h('origin');return !((site&&site!=='same-origin')||(origin&&origin!==(PUBLIC||url.origin)))};
  const ip=h('cf-connecting-ip')||peerIp;
  try{
   if(req.method==='POST'&&p==='/api/voice-token'){await body();
    if(!sameOrigin())throw new Refusal('ORIGIN','Request this from the SambungOps call page.',403);
    if(!env.TWILIO_ACCOUNT_SID||!env.TWILIO_API_KEY||!env.TWILIO_API_SECRET||!env.TWIML_APP_SID)throw new Refusal('NOT_CONFIGURED','Browser calling is not configured.',503);
    if(limited(ipHits,ip,IP_MAX))throw new Refusal('RATE','Too many demo calls from this network. Try again in a few minutes.',429);
    if(!store.bump('web-call',WEB_MAX))throw new Refusal('CALL_CAP','The demo line has reached its call limit for today.',429);
    const now=Date.now();for(const [k,x] of webSessions)if(x.exp<now)webSessions.delete(k);
    // The token must outlive the call: when it expires the browser drops the call (seen at 120 s while a caller held
    // during dispatch). It can only reach our TwiML app, and the webhook accepts each session once.
    const session=randomBytes(16).toString('hex');webSessions.set(session,{exp:now+900000,links:null,used:false});
    return send(200,{session,token:voiceToken({accountSid:env.TWILIO_ACCOUNT_SID,keySid:env.TWILIO_API_KEY,keySecret:env.TWILIO_API_SECRET,appSid:env.TWIML_APP_SID,identity:'web-'+session.slice(0,12),ttl:Math.ceil(CALL_MAX_MS/1000)+60})})}
   if(req.method==='POST'&&p==='/api/tech-voice-token'){await body();const ctx=auth();if(!ctx.role.startsWith('technician:'))throw new Refusal('ROLE','Technician link required.',403);
    if(!env.TWILIO_ACCOUNT_SID||!env.TWILIO_API_KEY||!env.TWILIO_API_SECRET)throw new Refusal('NOT_CONFIGURED','Browser calling is not configured.',503);
    // ponytail: 1-hour receive-only token, no refresh; the page asks to go on duty again after that.
    return send(200,{token:voiceToken({accountSid:env.TWILIO_ACCOUNT_SID,keySid:env.TWILIO_API_KEY,keySecret:env.TWILIO_API_SECRET,identity:techIdentity(ctx.id,ctx.role.split(':')[1]),incoming:true,ttl:3600})})}
   if(req.method==='GET'&&p==='/api/web-call'){const v=webSessions.get(url.searchParams.get('session')||'');
    if(!v||v.exp<Date.now())throw new Refusal('NOT_FOUND','Unknown call session.',404);
    return send(v.links?200:202,v.links?{caseId:v.caseId,vendor:v.links.vendor,customer:v.links.customer,iman:v.links['technician:iman'],mei:v.links['technician:mei']}:{pending:true})}
   if(req.method==='POST'&&p==='/api/demo'){const b=await body();return send(201,store.create(b.profile??'cold'))}
   if(req.method==='POST'&&p==='/twilio/voice'){const params=Object.fromEntries(new URLSearchParams(await text(16384)));
    if(!signed(PUBLIC+p+url.search,params,h('x-twilio-signature')))throw new Refusal('SIGNATURE','Invalid Twilio signature.',403);
    let leg=null,legBrowser=false;const legId=url.searchParams.get('leg');if(legId){const v=legs.get(legId);legs.delete(legId);if(!v||v.exp<Date.now()||!v.callSid||v.callSid!==params.CallSid)throw new Refusal('LEG','Unknown or expired outbound call.',403);leg=v.ctx;legBrowser=!!v.browser}
    // Browser calls must present an unused session from /api/voice-token: one token, one call.
    let session=null;if(String(params.From||'').startsWith('client:')&&!leg){const w=webSessions.get(params.session);if(!w||w.used||w.exp<Date.now()||params.From!=='client:web-'+String(params.session).slice(0,12))return xml(BUSY);w.used=true;session=params.session}
    // Reserve an anonymous-call slot now (released when the ticket expires or the call's socket closes); phone technician legs are bounded by MAX_CALLS instead.
    const anon=!leg||legBrowser;sweepTickets();if(anon){if(live>=LIVE_MAX)return xml(!leg&&!session?REJECT:BUSY);
     // Direct dial-ins to the number: a daily total and a per-caller-number cap, so an auto-dialler cannot drain the balance.
     // The caller number is stored only as a salted hash.
     if(!leg&&!session){const who=createHash('sha256').update((TOKEN||'')+String(params.From||'unknown')).digest('hex').slice(0,16);
      if(!store.bump('caller:'+who,PER_CALLER)||!store.bump('phone-in',PHONE_MAX))return xml(REJECT)}
     live++}
    // Opening language: the browser's locale on /call, else the line's DEFAULT_LANG; after that the call follows the caller.
    const lang=leg?staffLang[leg.role.split(':')[1]]||'en':langOf(params.lang)||langOf(env.DEFAULT_LANG)||'en';
    const ticket=randomBytes(18).toString('hex');tickets.set(ticket,{callSid:params.CallSid,leg,session,lang,reserved:anon,exp:Date.now()+60000});
    return xml(twiml((PUBLIC||url.origin).replace(/^http/,'ws')+'/twilio/relay?ticket='+ticket,leg?null:phrase(lang,'greeting'),(PUBLIC||url.origin)+'/twilio/relay-end'))}
   // Why a relay session ended (Twilio <Connect action>): logged for operators, then the call ends.
   if(req.method==='POST'&&p==='/twilio/relay-end'){const params=Object.fromEntries(new URLSearchParams(await text(16384)));
    if(!signed(PUBLIC+p+url.search,params,h('x-twilio-signature')))throw new Refusal('SIGNATURE','Invalid Twilio signature.',403);
    log.log('Relay ended '+String(params.CallSid).slice(0,40)+' status='+String(params.SessionStatus).slice(0,30)+(params.ErrorCode?' error='+String(params.ErrorCode).slice(0,10)+' '+String(params.ErrorMessage||'').slice(0,200):''));
    return xml('<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>')}
   if(req.method==='POST'&&p==='/api/call-technician'){const ctx=auth();if(ctx.role!=='vendor')throw new Refusal('ROLE','Vendor authorization required.',403);
    const {tech,via}=await body();const browser=via==='browser';
    // Phone calls cost real money and reach real people, so they need the operator's desk secret. Browser rings only
    // reach this case's own technician page: same-origin, per-IP limited, and counted apart from phone calls.
    if(browser){if(!sameOrigin())throw new Refusal('ORIGIN','Ring technicians from the SambungOps desk.',403);
     if(limited(ringHits,ip,5))throw new Refusal('RATE','Too many rings from this network. Try again in a few minutes.',429)}
    else{if(!DESK)throw new Refusal('NOT_CONFIGURED','Outbound calling is not configured. Nothing was recorded.',503);
     if(!same(DESK,h('x-desk-secret')))throw new Refusal('DESK_SECRET','Operator desk secret required to place calls.',403)}
    return send(200,await ring(ctx,tech,browser))}
   if(p==='/api/case'&&req.method==='GET')return send(200,store.view(auth()));
   if(p==='/api/event'&&req.method==='POST'){const ctx=auth();const applied=store.apply(ctx,await body());return send(200,{...applied,view:store.view(ctx)})}
   return send(404,{error:'Not found'})
  }catch(e){if(!(e instanceof Refusal))log.error(e);return send(e.status||500,{code:e.code||'INTERNAL',error:e.status?e.message:'Request failed.'})}
 }


 // Place a technician call for this case's open offer to them (desk button, or the voice agent's dispatch).
 // Phone calls reach real people and cost money: callers check the desk secret first, and the daily caps apply here.
 async function ring(ctx,tech,browser){
  const s=store.state(ctx),o=[s.alt,s.offer].find(x=>x?.tech===tech&&x.status==='pending');
  if(!o)throw new Refusal('NO_OFFER','No pending offer for that technician.',422);
  const to=browser?'client:'+techIdentity(ctx.id,tech):env['TECH_PHONE_'+String(tech).toUpperCase()];if(!env.TWILIO_ACCOUNT_SID||!TOKEN||!env.TWILIO_FROM_NUMBER||!PUBLIC||!to)throw new Refusal('NOT_CONFIGURED','Outbound calling is not configured. Nothing was recorded.',503);
  const key=ctx.tenant+'/'+ctx.id+'/'+o.no,coolKey=browser?ctx.tenant+'/'+ctx.id+'/'+tech:tech,last=lastCall.get(coolKey)||0;
  if(inflight.has(key))throw new Refusal('CALL_IN_PROGRESS','A call for this offer is already being placed.',409);
  if(Date.now()-last<COOLDOWN)throw new Refusal('COOLDOWN','This technician was called moments ago.',429);
  if(!store.bump(browser?'browser-ring':'phone-call',browser?WEB_MAX:MAX_CALLS))throw new Refusal('CALL_CAP','Outbound call limit for today reached.',429);
  inflight.add(key);lastCall.set(coolKey,Date.now());
  const legId=randomBytes(18).toString('hex');for(const [k,x] of legs)if(x.exp<Date.now())legs.delete(k);
  // ponytail: a webhook that beats the Calls API response (callSid not yet stored) is refused; retry-safe since nothing is recorded.
  legs.set(legId,{ctx:{tenant:ctx.tenant,id:ctx.id,role:'technician:'+tech},browser,exp:Date.now()+600000});
  try{const callSid=await placeCall({sid:env.TWILIO_ACCOUNT_SID,token:TOKEN,from:env.TWILIO_FROM_NUMBER,to,url:PUBLIC+'/twilio/voice?leg='+legId,base:env.TWILIO_API_BASE||undefined});legs.get(legId).callSid=callSid;return {callSid,status:'calling',offerNo:o.no}}catch(e){legs.delete(legId);throw e}finally{inflight.delete(key)}}

 // ConversationRelay socket. Returns null (refuse with 403) or open(peer) -> {message(text), close()},
 // where peer is {send(obj), close()} from the runtime's WebSocket.
 // ponytail: speech length estimated from text (ElevenLabs pace measured on recorded demo calls); ConversationRelay
 // sends no playback-finished event to wait on.
 const speechMs=t=>{const han=(t.match(/[\u3400-\u9fff]/g)||[]).length;return han*230+(t.length-han)*65+1200};
 function relay(pathAndQuery,sig){
  const [p,q]=pathAndQuery.split('?');
  const ticket=p==='/twilio/relay'&&signed(PUBLIC.replace(/^http/,'ws')+pathAndQuery,{},sig)&&takeTicket(new URLSearchParams(q).get('ticket'));
  if(!ticket)return null;
  return peer=>{
   // SAMBUNG_AUTO_DISPATCH=phone|browser: the agent rings technicians itself while the customer holds (demo setups
   // with technicians on duty). Unset, the customer is told the desk will call back.
   const auto=env.SAMBUNG_AUTO_DISPATCH,dispatch=!ticket.leg&&['phone','browser'].includes(auto)?tech=>ring(call.vendor,tech,auto==='browser'):null;
   const call=ticket.leg?new TechnicianCallSession(store,ticket.leg,{interpret:techInterp,lang:ticket.lang}):new CallSession(store,{interpret:interp,lang:ticket.lang,dispatch});
   let chain=Promise.resolve(),closed=false;
   // Twilio cuts speech off at {type:'end'}, so hold it until the text before it has had time to play.
   const send=out=>{let wait=0;for(const m of out){if(m.type!=='end'){peer.send(m);if(m.token)wait+=speechMs(m.token);continue}
    setTimeout(()=>{if(closed)return;peer.send(m);setTimeout(()=>peer.close(),5000)},wait)}};
   const limit=setTimeout(()=>send([{type:'text',token:'This demo call has reached its time limit. Goodbye.',last:true},{type:'end'}]),CALL_MAX_MS);
   // While a dispatch is in progress, report what the technician legs changed.
   const poll=dispatch&&setInterval(()=>{chain=chain.then(async()=>{if(closed)return;const out=await call.tick();if(out.length&&env.SAMBUNG_LOG_TRANSCRIPTS==='1')log.log('tick -> said '+JSON.stringify(out.map(m=>m.token).filter(Boolean).join(' ').slice(0,600)));send(out)}).catch(e=>log.error(e))},2000);
   return {
    message(text){chain=chain.then(async()=>{let msg;try{msg=JSON.parse(text)}catch{return}
     if(msg.type==='setup'&&!call.callSid&&msg.callSid!==ticket.callSid){peer.close();return}
     const out=await call.handle(msg);
     // Opt-in debugging for synthetic test calls only: never enable with real callers.
     if(env.SAMBUNG_LOG_TRANSCRIPTS==='1'&&msg.type==='prompt'&&msg.last)log.log('heard['+msg.lang+'] '+JSON.stringify(msg.voicePrompt)+' -> said '+JSON.stringify(out.map(m=>m.token).filter(Boolean).join(' ').slice(0,600)));
     if(msg.type==='setup'&&ticket.session&&call.links){const w=webSessions.get(ticket.session);if(w){w.links=call.links;w.caseId=call.caseId}}
     if(msg.type==='setup')log.log('Call '+call.callSid+' -> case '+call.caseId+(env.SAMBUNG_PRINT_LINKS==='1'&&call.links?' vendor desk: /desk#access='+call.links.vendor:''));
     send(out);
    }).catch(e=>{log.error(e);peer.send({type:'text',token:'Sorry, the service desk had a problem. Nothing new was confirmed. A person will call you back.',last:true})})},
    close(){if(closed)return;closed=true;clearTimeout(limit);clearInterval(poll);if(ticket.reserved)live--}}}
 }
 return {fetch,relay};
}
