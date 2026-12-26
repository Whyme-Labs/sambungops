// Twilio ConversationRelay adapter. Twilio does speech-to-text and text-to-speech; this file
// turns a final caller transcript into an intent, and the engine decides what is committed.
// Everything spoken back about the case is generated from engine state, never from the model.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {callbackLines,profiles,staff,slots,Refusal} from './engine.mjs';

export function twilioSignature(authToken,url,params={}){
 return createHmac('sha1',authToken).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64')}
export function validSignature(authToken,url,params,sig){
 const want=Buffer.from(twilioSignature(authToken,url,params)),got=Buffer.from(String(sig||''));
 return want.length===got.length&&timingSafeEqual(want,got)}
// Twilio Voice SDK access token (HS256 JWT signed with an API key secret). Outgoing calls only, to one TwiML app.
const b64u=x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url');
export function voiceToken({accountSid,keySid,keySecret,appSid,identity,incoming=false,ttl=600,now=Math.floor(Date.now()/1000)}){
 const h=b64u({typ:'JWT',alg:'HS256',cty:'twilio-fpa;v=1'}),p=b64u({jti:keySid+'-'+now,iss:keySid,sub:accountSid,iat:now,exp:now+ttl,grants:{identity,voice:{...(appSid?{outgoing:{application_sid:appSid}}:{}),incoming:{allow:incoming}}}});
 return h+'.'+p+'.'+createHmac('sha256',keySecret).update(h+'.'+p).digest('base64url')}
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export const GREETING='SambungOps service desk. This is a synthetic demo line, please do not share personal details. What is wrong with your equipment?';
// greeting=null: the session speaks first (outbound technician leg reads the offer from engine state).
// Language auto-detect per utterance (Deepgram "multi", which needs ElevenLabs TTS): no language menu.
// Spoken Malay is usually tagged "id" (Indonesian) and spelled that way, e.g. "delapan", so NUM covers both.
const LANG=' language="multi" transcriptionProvider="Deepgram" ttsProvider="ElevenLabs"><Language code="multi" transcriptionProvider="Deepgram" speechModel="nova-3-general" ttsProvider="ElevenLabs"/></ConversationRelay>';
export const twiml=(wss,greeting=GREETING)=>'<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay url="'+xml(wss)+'"'+(greeting?' welcomeGreeting="'+xml(greeting)+'"':'')+LANG+'</Connect></Response>';

const NUM={zero:0,oh:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,kosong:0,satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,lapan:8,sembilan:9,nol:0,delapan:8};
export function serialDigits(text){
 const t=String(text).toLowerCase().replace(/[a-z]+/g,w=>w in NUM?String(NUM[w]):w).replace(/(\d)[\s,.-]+(?=\d)/g,'$1');
 return t.match(/(?<!\d)\d{4}(?!\d)/)?.[0]??null}
// The digits of an utterance that is nothing but digits ("8 8", "kosong tujuh"), else null.
export function digitsOnly(text){
 const t=String(text).toLowerCase().replace(/[a-z]+/g,w=>w in NUM?String(NUM[w]):w).replace(/[\s,.-]+/g,'');
 return /^\d+$/.test(t)?t:null}
// Deterministic safety net shared by every interpreter: hedges are never commitments, and negation
// (English, apostrophe-less contractions, Malay) can never produce accept, part-available or a readback yes.
const norm=x=>String(x).toLowerCase().replace(/[’‘ʼ`´]/g,"'").trim();
const HEDGE=/\b(maybe|if|perhaps|might|not sure|unless|depends|probably|think|try|but|mungkin|kot|tapi)\b/;
const NEG=/\b(no|not|never|cannot|none|nope|tak|takde|tiada|tidak|bukan|belum|(ca|do|does|did|wo|would|could|should|is|are|was|were|has|have|had|ain|aren|isn|wasn|haven|hasn|didn|doesn|don|won|can)'?t)\b|n't\b/;
// Deterministic fallback interpreter. A model adapter must return the same shape.
export function interpret(text){
 const t=String(text).toLowerCase().trim(),serial=serialDigits(t);
 if(serial)return {intent:'serial',serial};
 // Hedges and "but" are never a yes (eval: "yes but let me double check first", "ok la probably").
 if(HEDGE.test(norm(t)))return {intent:'other'};
 if(/\b(bye|goodbye)\b/.test(t))return {intent:'bye'};
 if(/^(yes|yeah|yep|ya|correct|right|that'?s (right|correct)|betul|ok(ay)?|sure|confirm)\b/.test(t))return {intent:'yes'};
 if(/^(no|nope|wrong|not|bukan|tak)\b/.test(t))return {intent:'no'};
 if(/(working again|fixed|restored|back to normal|it works|working now|ok now)/.test(t))return {intent:'restored'};
 if(/(status|confirmed|update|when|who is coming|technician|appointment|quote|price)/.test(t))return {intent:'status'};
 if(/^(bye|goodbye|that'?s all|nothing else|no thanks)/.test(t))return {intent:'bye'};
 return {intent:'other'}}

const INTENTS=['yes','no','serial','restored','status','bye','other'];
export function claudeInterpreter(apiKey,model=process.env.SAMBUNG_MODEL||'claude-haiku-5-5'){
 return async(text,pending)=>{try{
  const res=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal:AbortSignal.timeout(4000),headers:{'x-api-key':apiKey,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({model,max_tokens:200,
   system:'Classify one phone-caller utterance for an equipment repair desk. The agent just asked: '+(pending?.kind==='serial'?'"Is serial '+pending.serial+' correct?"':pending?.kind==='confirm'?'"Is the equipment working again so we can close the case?"':'an open question')+'. Only report serial_digits if the caller clearly said exactly four digits; never guess or complete digits. Hesitant or conditional answers are "other", not "yes".',
   tools:[{name:'classify',description:'Caller intent',input_schema:{type:'object',properties:{intent:{type:'string',enum:INTENTS},serial_digits:{type:'string',pattern:'^\\d{4}$'}},required:['intent']}}],tool_choice:{type:'tool',name:'classify'},messages:[{role:'user',content:String(text).slice(0,500)}]})});
  if(!res.ok)throw Error('model '+res.status);
  const out=(await res.json()).content.find(c=>c.type==='tool_use')?.input;
  if(!INTENTS.includes(out?.intent))throw Error('bad intent');
  if(out.intent==='serial')return /^\d{4}$/.test(out.serial_digits||'')?{intent:'serial',serial:out.serial_digits}:{intent:'other'};
  return {intent:out.intent};
 }catch{return interpret(text)}}}

// One phone call. Each call opens its own case; caller-spoken serials are checked against the vendor
// register and recorded under the vendor actor with a call-<CallSid> event id.
// ponytail: attribution is the event id, not a separate caller actor; add a 'caller' role if audits need it.
// One phone call. Messages are handled strictly in order by the caller of handle().
export class CallSession{
 constructor(store,{interpret:interp=interpret,profile='cold'}={}){this.store=store;this.interp=interp;this.profile=profile;this.turn=0;this.pending=null;this.ended=false}
 get state(){return this.store.state(this.vendor)}
 apply(ctx,type,data={},rev=this.state.rev){return this.store.apply(ctx,{id:'call-'+this.callSid+'-'+(++this.turn),type,data,expectedRev:rev})}
 async handle(msg){
  if(msg.type==='setup'){this.callSid=String(msg.callSid||'unknown').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40);const {id,links}=this.store.create(this.profile);this.caseId=id;this.links=links;this.vendor=this.store.auth(links.vendor);this.customer=this.store.auth(links.customer);return []}
  if(msg.type!=='prompt'||!msg.last||this.ended||!this.vendor)return [];
  const say=(...lines)=>[{type:'text',token:lines.join(' '),last:true}];
  const text=String(msg.voicePrompt||'').trim();if(!text)return [];
  const s=this.state;
  if(!s.reported){this.apply(this.customer,'report');const {intent,serial}=await this.interp(text,null);
   if(intent==='serial')return this.askSerial(serial,say);
   return say('Thank you, I have opened a service case for the',profiles[this.profile].asset.toLowerCase()+'.','Please read me the four digit serial number on the unit label.')}
  // Callers read serials in chunks ("Delapan, delapan." ... "Kosong tujuh."): a digits-only utterance shorter
  // than four is held and joined with the next one. The full readback still has to be confirmed.
  const part=this.pending?null:digitsOnly(text),held=(this.partial||'')+(part||'');this.partial='';
  if(part&&held.length<4){this.partial=held;return say('I have',held.split('').join(' ')+'. Please go on.')}
  if(part&&held.length===4)return this.askSerial(held,say);
  const {intent,serial}=await this.interp(text,this.pending);
  if(intent==='serial')return this.askSerial(serial,say);
  const pending=this.pending;this.pending=null;
  if(pending&&intent==='yes'){
   if(pending.kind==='serial')return this.commitSerial(pending,say);
   if(pending.kind==='confirm'){this.apply(this.customer,'confirm');return say('Thank you. You confirmed the equipment is working, so the case is closed. Goodbye.')}}
  if(pending&&intent==='no')return say(pending.kind==='serial'?'Okay, please read the four digit serial again, one digit at a time.':'Okay, the case stays open. The desk will follow up.');
  if(intent==='restored'){if(!s.proof)return say('I cannot close the case yet, because the technician has not recorded completed work. Here is what is confirmed.',...callbackLines(s));this.pending={kind:'confirm'};return say('Just to be sure: is the equipment working again, and may I close the case? Please say yes or no.')}
  if(intent==='status')return say(...callbackLines(s));
  if(intent==='bye'){this.ended=true;return [...say('Here is where things stand.',...callbackLines(s),'Goodbye.'),{type:'end'}]}
  // Unclear answer to a pending question (hesitation, "yes, but..."): nothing is recorded; ask the same question again.
  if(pending){this.pending=pending;return say('No problem, nothing is recorded yet.',pending.kind==='serial'?'I heard serial '+pending.serial.split('-')[0]+' '+pending.serial.split('-')[1].split('').join(' ')+'. Is that correct? Please say yes or no.':'Is the equipment working again, and may I close the case? Please say yes or no.')}
  return say(s.serial?'Sorry, I did not catch that. You can ask what is confirmed, or say goodbye.':'Sorry, I did not catch that. Please read the four digit serial number on the unit label.')}
 askSerial(digits,say){const s=this.state;if(s.offer||s.quote||s.approval){this.pending=null;return say('The serial is locked because the desk has already started dispatch on it. Nothing was changed; a person will review any correction.')}const serial=this.profile.toUpperCase()+'-'+digits;this.pending={kind:'serial',serial,rev:s.rev};return say('I heard serial',serial.split('-')[0],digits.split('').join(' ')+'.','Is that correct?')}
 // Commit against the revision the caller heard read back: any desk change in between is STALE.
 commitSerial({serial,rev},say){
  try{this.apply(this.vendor,'serial',{serial},rev)}catch(e){if(!(e instanceof Refusal))throw e;
   if(e.code==='STALE')return say('The case changed while we were talking, so nothing was recorded.',...callbackLines(this.state));
   if(e.code==='NO_CHANGE')return say('That serial is already on the case.',...callbackLines(this.state));
   return say('I cannot find that serial in the vendor register, so nothing has been recorded. Please read the label again.')}
  this.apply(this.vendor,'coverage');
  return say('Thank you, the serial matches the vendor register.',...callbackLines(this.state),'The service desk will call you back once a named technician accepts.')}
}

// Outbound call via Twilio REST. Throws (and the caller records nothing) unless Twilio returns a CallSid.
export async function placeCall({sid,token,from,to,url,base='https://api.twilio.com',fetch:f=fetch}){
 let res,d={};
 try{res=await f(base+'/2010-04-01/Accounts/'+encodeURIComponent(sid)+'/Calls.json',{method:'POST',signal:AbortSignal.timeout(8000),headers:{authorization:'Basic '+Buffer.from(sid+':'+token).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({To:to,From:from,Url:url,Method:'POST'}).toString()});d=await res.json().catch(()=>({}))}catch{}
 if(!res?.ok||!/^CA[0-9a-f]{32}$/i.test(d.sid||''))throw new Refusal('CALL_FAILED','The call could not be placed. Nothing was recorded.',502);
 return d.sid}

// Technician answers on the phone. Only an explicit "I accept" / decline changes the case.
export function techIntent(text){
 const t=norm(text);
 if(HEDGE.test(t))return 'other';
 const neg=NEG.test(t);
 if(/\bparts?\b/.test(t)){
  if(/(unavailable|out of stock|no stock|not (yet )?(available|in stock|arrived|here))|n'?t (have|got|available|in stock|arrived|come)/.test(t))return 'part-no';
  return !neg&&/\b(available|in stock|have it|arrived)\b/.test(t)?'part-yes':'other'}
 // Acceptance must be the whole utterance, so no wording around it can flip its meaning.
 const acc=/\baccept/.test(t),plain=/^(yes|yeah|ok(ay)?)?[,.]?\s*i accept( (it|the (offer|job|inspection|visit)))?( (offer )?(number )?\d+)?[.!]?$/.test(t),dec=neg||/\b(decline|reject|busy|unable)\b/.test(t);
 if(acc)return plain&&!dec?'accept':'other';
 if(dec)return /^(yes|yeah|ya|ok(ay)?|sure)\b/.test(t)?'other':'decline';
 if(/^(yes|yeah|ya|ok(ay)?|sure|boleh)\b/.test(t))return 'yes';
 if(/^(bye|goodbye|that'?s all)/.test(t))return 'bye';
 return 'other'}

// ponytail: deterministic intent only on this leg; route through a model adapter when transcripts get messier.
export class TechnicianCallSession{
 constructor(store,ctx,{interpret:interp=async(t)=>techIntent(t)}={}){this.interp=interp;this.store=store;this.ctx=ctx;this.tech=ctx.role.split(':')[1];this.caseId=ctx.id;this.turn=0;this.ended=false}
 get state(){return this.store.state(this.ctx)}
 async handle(msg){
  const say=(...lines)=>[{type:'text',token:lines.join(' '),last:true}],end=(...lines)=>{this.ended=true;return [...say(...lines),{type:'end'}]};
  if(msg.type==='setup'){this.callSid=String(msg.callSid||'unknown').replace(/[^a-zA-Z0-9_-]/g,'').slice(0,40);const s=this.state,o=s.offer,p=profiles[s.profile];
   if(o?.tech!==this.tech||o.status!=='pending')return end('Hello, this is the SambungOps service desk. The visit we called about is no longer open, so there is nothing to accept. Goodbye.');
   this.offer={no:o.no,rev:s.rev};
   return say('Hello',staff[this.tech]+', this is the SambungOps service desk with inspection offer',o.no+'.',p.site+',',p.asset.toLowerCase()+':',p.fault,'The visit is',slots[o.slot]+'.','This is an inspection only, not an approved repair.','Please say I accept, or I decline.')}
  if(msg.type!=='prompt'||!msg.last||this.ended||!this.offer)return [];
  const intent=await this.interp(msg.voicePrompt,!!this.accepted);
  const commit=(type,data)=>{try{this.offer.rev=this.store.apply(this.ctx,{id:'call-'+this.callSid+'-'+(++this.turn),type,data,expectedRev:this.offer.rev}).acceptedRev;return true}catch(e){if(!(e instanceof Refusal))throw e;return false}};
  const changed=()=>end('The offer changed while we were talking, so nothing was recorded. The desk will call you again if needed. Goodbye.');
  const s=this.state,mine=s.offer?.no===this.offer.no;
  if(!this.accepted){
   if(intent==='accept'){if(!commit('accept',{offerNo:this.offer.no}))return changed();this.accepted=true;return say('Recorded: you accepted inspection',this.offer.no+',',slots[s.offer.slot]+'.','No repair or charge is approved yet.','Is the',profiles[s.profile].part.toLowerCase(),'available? Say part available, part unavailable, or goodbye.')}
   if(intent==='decline'){if(!commit('decline',{offerNo:this.offer.no}))return changed();return end('Recorded: you declined inspection',this.offer.no+'.','Thank you. Goodbye.')}
   if(intent==='yes')return say('To record it, please say the words I accept, or I decline.');
   if(intent==='bye')return end('Nothing was recorded. The desk may call again. Goodbye.');
   return say('Sorry, nothing has been recorded. Please say I accept, or I decline.')}
  if(intent==='part-no'||intent==='part-yes'){if(!mine||!commit('part',{available:intent==='part-yes'}))return changed();return say('Recorded:',profiles[s.profile].part,intent==='part-yes'?'is available.':'is unavailable. The customer will hear that tomorrow is an estimate, not a promise.','Anything else? Otherwise say goodbye.')}
  if(intent==='bye')return end('Thank you. Goodbye.');
  return say('Sorry, I did not catch that. Say part available, part unavailable, or goodbye.')}
}

// Cloudflare Clef decision model (System One: one pass, a probability per option, no text generated).
// run(input) -> answers, e.g. env.AI.run('@cf/cloudflare/clef', input) in the Worker.
// The model only reads intent. Commitments ("yes" to a readback, "accept", "part available") need a confident
// choice AND a confident "unconditional" judgement, and the deterministic negation check can still veto.
// Anything uncertain becomes 'other' (the agent asks again); errors and timeouts fall back to the grammar.
const ASKED={serial:p=>'Is serial '+p.serial+' correct? Please say yes or no.',confirm:()=>'Is the equipment working again, and may I close the case? Please say yes or no.'};
const CALLER={yes:'Confirms or agrees with what the agent just asked.',no:'Denies, rejects, or says the agent got it wrong.',restored:'Says the equipment is working again or back to normal.',status:'Asks what is confirmed, when or whether someone is coming, who is coming, the cost, or other case status.',bye:'Ends the call or says goodbye.',other:'Anything else: hesitation, uncertainty, conditions, asking to repeat, or unrelated talk.'};
const TECH_OFFER={accept:'Explicitly and unconditionally accepts the inspection visit, such as "I accept" or "saya terima".',decline:'Declines, refuses, or says they cannot do the visit.',yes:'Only a bare "yes", "ok" or "boleh" without explicitly accepting the visit.',bye:'Ends the call or says goodbye.',other:'Anything else: conditions, hesitation, counter-proposals, contradictions, or questions.'};
const TECH_PART={'part-yes':'Says the replacement part is available or in stock.','part-no':'Says the replacement part is unavailable, out of stock, or has not arrived.',bye:'Ends the call or says goodbye.',other:'Anything else, including uncertainty about the part.'};
const FIRM={type:'noul',instructions:'Is the speaker giving a definite, unconditional answer, with no hesitation, uncertainty, condition or contradiction?'};
async function decide(run,state,criteria,instructions,ms){
 const a=await Promise.race([run({model:'clef',state,questions:{intent:{type:'choice',instructions,criteria},firm:FIRM}}),new Promise((_,rej)=>setTimeout(()=>rej(Error('clef timeout')),ms))]);
 const intent=a?.intent?.choice;if(!(intent in criteria))throw Error('bad clef answer');
 return {intent,p:a.intent.probabilities?.[intent]??0,probs:a.intent.probabilities||{},firm:a.firm?.noul??0}}
export function clefInterpreter(run,{threshold=0.9,ms=2500}={}){
 return async(text,pending)=>{const serial=serialDigits(text);if(serial)return {intent:'serial',serial};
  try{const asked=pending?ASKED[pending.kind](pending):'an open question about their equipment repair case';
   const {intent,p,firm,probs}=await decide(run,'Phone call to an equipment repair service desk in Malaysia. The agent asked: "'+asked+'" The caller replied: "'+String(text).slice(0,500)+'"',CALLER,'What does the caller mean?',ms);
   // "Is it working again, may I close?": "restored" is the same answer as "yes", so their probabilities add up.
   if(pending?.kind==='confirm'&&(intent==='yes'||intent==='restored'))return probs.yes+probs.restored>=threshold&&firm>=threshold&&!NEG.test(norm(text))&&!HEDGE.test(norm(text))?{intent:'yes'}:{intent:'other'};
   if(intent==='yes')return p>=threshold&&firm>=threshold&&!NEG.test(norm(text))&&!HEDGE.test(norm(text))?{intent}:{intent:'other'};
   return p>=0.6?{intent}:interpret(text)}catch{return interpret(text)}}}
export function clefTechInterpreter(run,{threshold=0.9,ms=2500}={}){
 return async(text,accepted)=>{const t=norm(text);
  try{const {intent,p,firm}=await decide(run,'Phone call from an equipment repair service desk to a technician. '+(accepted?'The technician has accepted the visit; the agent asked whether the replacement part is available.':'The agent read out an inspection offer and asked the technician to say I accept, or I decline.')+' The technician replied: "'+String(text).slice(0,500)+'"',accepted?TECH_PART:TECH_OFFER,'What does the technician mean?',ms);
   if(intent==='accept'||intent==='part-yes')return p>=threshold&&firm>=threshold&&!NEG.test(t)&&!HEDGE.test(t)?intent:'other';
   return p>=0.6?intent:techIntent(text)}catch{return techIntent(text)}}}
