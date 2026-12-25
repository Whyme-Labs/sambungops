// Twilio ConversationRelay adapter. Twilio does speech-to-text and text-to-speech; this file
// turns a final caller transcript into an intent, and the engine decides what is committed.
// Everything spoken back about the case is generated from engine state, never from the model.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {callbackLines,profiles,Refusal} from './engine.mjs';

export function twilioSignature(authToken,url,params={}){
 return createHmac('sha1',authToken).update(url+Object.keys(params).sort().map(k=>k+params[k]).join('')).digest('base64')}
export function validSignature(authToken,url,params,sig){
 const want=Buffer.from(twilioSignature(authToken,url,params)),got=Buffer.from(String(sig||''));
 return want.length===got.length&&timingSafeEqual(want,got)}
const xml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export const GREETING='SambungOps service desk. This is a synthetic demo line, please do not share personal details. What is wrong with your equipment?';
export const twiml=wss=>'<?xml version="1.0" encoding="UTF-8"?><Response><Connect><ConversationRelay url="'+xml(wss)+'" welcomeGreeting="'+xml(GREETING)+'"/></Connect></Response>';

const NUM={zero:0,oh:0,one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,kosong:0,satu:1,dua:2,tiga:3,empat:4,lima:5,enam:6,tujuh:7,lapan:8,sembilan:9};
export function serialDigits(text){
 const t=String(text).toLowerCase().replace(/[a-z]+/g,w=>w in NUM?String(NUM[w]):w).replace(/(\d)[\s,.-]+(?=\d)/g,'$1');
 return t.match(/(?<!\d)\d{4}(?!\d)/)?.[0]??null}
// Deterministic fallback interpreter. A model adapter must return the same shape.
export function interpret(text){
 const t=String(text).toLowerCase().trim(),serial=serialDigits(t);
 if(serial)return {intent:'serial',serial};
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
  if(pending)this.pending=pending;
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
