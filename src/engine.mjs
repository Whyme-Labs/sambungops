// Pure service domain. Monetary values are integer MYR sen. No calls or payments.
export const profiles = {
  cold:{label:'Commercial refrigeration',asset:'Walk-in chiller',trade:'Commercial cooling',part:'Evaporator fan',site:'Kopi Selatan · Bangsar',fault:'Walk-in chiller temperature is rising during lunch service.'},
  retail:{label:'Retail IT / POS',asset:'Till terminal',trade:'Retail systems',part:'Terminal PSU',site:'Kedai Ria · Sentul',fault:'Checkout terminal does not start before opening.'},
  building:{label:'Property HVAC',asset:'Air handler',trade:'Building HVAC',part:'Fan drive',site:'Meranti Offices · PJ',fault:'Air handler has stopped during operating hours.'},
  industrial:{label:'Industrial service',asset:'Monitoring gateway',trade:'Industrial monitoring',part:'Interface module',site:'Maju Works · Shah Alam',fault:'Gateway is offline; plant readings are unavailable.'}
};
export const staff = {iman:'Iman Rahman',mei:'Mei Tan',kai:'Kai Lee'};
export const slots = {tonight:'Today, 9:00 pm MYT',tomorrow:'Tomorrow, 10:00 am MYT',later:'Day after tomorrow, 10:00 am MYT'};
// Hours from the report to each visit window.
export const slotHours = {tonight:8,tomorrow:22,later:46};
// What the agent may agree without a person: a technician's new time inside the customer's service window.
// Anything else is referred to the desk, which can still retime by hand.
// ponytail: one policy for every profile; make it per contract when contracts differ.
export const policy = {serviceHours:24};
export const SERVICE_HOURS = policy.serviceHours;
// Visit commitments. Each one is a record with a trail of moves; this table is its whole lifecycle:
// which status a move needs, the status it leaves, and who may make it ('tech' = that visit's technician).
// Status "released": the visit was replaced by an earlier one another technician accepted.
export const MOVES = {
  accept:{from:'pending',to:'accepted',by:'tech'}, decline:{from:'pending',to:'declined',by:'tech'},
  counter:{from:'pending',by:'tech'}, answered:{from:'pending',by:'tech'}, withdraw:{from:'accepted',to:'withdrawn',by:'tech'},
  unanswered:{from:'pending',to:'unanswered',by:'vendor'}, retime:{from:'pending',by:'vendor'}};
// Derived views every reader uses: the visit that counts (accepted, else the latest), an open earlier-visit
// request beside an accepted one, and the visit it replaced.
function views(s){const acc=s.visits.findLast(x=>x.status==='accepted');s.offer=acc||s.visits.at(-1)||null;s.alt=acc&&s.visits.findLast(x=>x.status==='pending')||null;s.released=s.visits.findLast(x=>x.status==='released')||null}
export const roles=['vendor','technician:iman','technician:mei','technician:kai','customer'];
export class Refusal extends Error {constructor(code,message,status=422){super(message);this.code=code;this.status=status}}
function fail(code,msg,status){throw new Refusal(code,msg,status)}
function need(test,code,message,status){if(!test)fail(code,message,status)}
function str(x,max=220){return typeof x==='string' && x.trim().length>0 && x.length<=max}
function technician(actor,s){const id=actor.split(':')[1];need(actor.startsWith('technician:') && s.offer?.tech===id,'WRONG_TECH','Only the assigned technician can respond.',403);return id}
function seeded(p){return {initial:p+'-8801',correct:p+'-8807'}}
export function fresh(profile='cold'){need(Object.hasOwn(profiles,profile),'BAD_PROFILE','Unknown service profile.');return {profile,rev:0,reported:false,serial:null,assetVersion:0,coverage:null,visits:[],offer:null,alt:null,released:null,offerNo:0,quote:null,quoteNo:0,approval:null,part:null,proof:null,closed:false,callback:null,escalation:null}}
export function serials(s){return seeded(s.profile.toUpperCase())}
function cleanTerms(n){need(Number.isSafeInteger(n)&&n>0&&n<=10000000,'BAD_AMOUNT','Enter a positive charge in MYR sen.');return n}
export function callbackLines(s){let l=[]; const p=profiles[s.profile];
  if(s.serial)l.push('Asset: '+s.serial+'. '+(s.coverage?.label||'Warranty has not been checked')+'.');
  if(s.offer?.status==='accepted')l.push(staff[s.offer.tech]+' accepted an inspection: '+slots[s.offer.slot]+'.');else l.push('No inspection appointment is confirmed.');
  if(s.alt)l.push(staff[s.alt.tech]+' has been asked for an earlier visit, '+slots[s.alt.slot]+'. Not confirmed.');
  if(s.quote)l.push('Repair quote: RM'+(s.quote.sen/100).toFixed(2)+'. '+(s.approval?.quoteNo===s.quote.no?'Approved for this quote only; no payment collected.':'Fresh manager approval is pending.'));
  if(s.part)l.push(s.part.available?p.part+' is marked available.':p.part+' is unavailable. Earliest estimate: tomorrow, not a delivery promise.');
  l.push(s.closed?'Customer verified restoration; case closed.':s.proof?'Technician reported restoration; customer confirmation pending.':'Repair is not confirmed complete.');
  return l}
export function transition(prev,actor,cmd){const s=structuredClone(prev);const t=cmd.type;const d=cmd.data??{};
  // Cases stored before visits were records.
  s.visits??=[s.offer,s.alt].filter(Boolean).map(x=>({...x,trail:[]}));views(s);
  const step=(x,move,extra={})=>x.trail.push({rev:s.rev+1,by:actor,move,...extra});
  // A referral this visit raised is settled once a time inside the window is agreed or the visit is accepted.
  const settle=x=>{if(x.referred&&s.escalation===x.referred)s.escalation=null;delete x.referred};
  need(Object.hasOwn(profiles,s.profile)&&roles.includes(actor),'BAD_ROLE','Unknown actor.',403);
  need(Number.isSafeInteger(cmd.expectedRev)&&cmd.expectedRev===s.rev,'STALE','Case changed. Refresh and review the current terms.',409);
  const v=()=>need(actor==='vendor','ROLE','Vendor authorization required.',403);
  const cust=()=>need(actor==='customer','ROLE','Customer confirmation required.',403);
  const inspection=()=>need(s.offer?.status==='accepted','NO_VISIT','A named technician must accept the inspection.');
  const active=()=>need(s.reported&&!s.closed,'NOT_OPEN','An open service case is required.');
  if(t!=='report' && t!=='reopen')active();
  let note=''; const mark=n=>{note=n};const checkSerial=()=>need(s.serial,'NO_ASSET','Verify the asset serial first.');
  switch(t){
    case 'report':cust();need(!s.reported,'ALREADY_OPEN','Case already reported.');s.reported=true;mark(profiles[s.profile].fault);break;
    case 'serial':{v();const ids=serials(s);need([ids.initial,ids.correct].includes(d.serial),'UNKNOWN_ASSET','Serial is not in the vendor asset register.');need(s.serial!==d.serial,'NO_CHANGE','This serial is already selected.');s.serial=d.serial;s.assetVersion++;s.coverage=s.part=s.quote=s.approval=s.proof=null;s.visits=[];s.escalation=null;mark('Verified '+s.serial+'; prior asset-dependent decisions no longer apply.');break}
    case 'coverage':v();checkSerial();need(!s.coverage,'ALREADY_CHECKED','Coverage is already recorded.');{const included=s.serial===serials(s).initial;s.coverage={ref:included?'W-12 §2':'S-07 §4',label:included?'Parts and labour covered':'Inspection covered; parts billed separately',assetVersion:s.assetVersion};mark(s.coverage.label+' · '+s.coverage.ref);}break;
    case 'offer':{v();need(s.coverage,'NO_COVERAGE','Review the applicable warranty first.');need(!s.proof,'PROOF_PENDING','The repair is reported done; wait for the customer or reopen.');need(['iman','mei'].includes(d.tech),'QUALIFICATION','This technician lacks the required service qualification.');need(Object.hasOwn(slots,d.slot),'BAD_SLOT','Choose an available visit window.');
      const acc=s.offer?.status==='accepted'?s.offer:null;need(!s.visits.some(x=>x.status==='pending'),'OFFER_ACTIVE','Another offer is still waiting for an answer.');
      // An accepted visit stays confirmed while another technician is asked for an earlier window.
      if(acc){need(d.tech!==acc.tech,'QUALIFICATION','Ask a different qualified technician.');need(slotHours[d.slot]<slotHours[acc.slot],'NOT_EARLIER','Only an earlier window can be requested while a visit is confirmed.')}
      const x={no:++s.offerNo,tech:d.tech,slot:d.slot,status:'pending',assetVersion:s.assetVersion,trail:[]};step(x,'offer',{slot:d.slot});s.visits.push(x);s.escalation=null;
      mark(acc?'Asked '+staff[d.tech]+' for an earlier visit, '+slots[d.slot]+'. '+staff[acc.tech]+', '+slots[acc.slot]+', stays confirmed meanwhile.':'Offered inspection to '+staff[d.tech]+' for '+slots[d.slot]+'. Awaiting explicit acceptance.');break}
    case 'accept':case 'decline':case 'counter':case 'answered':case 'withdraw':case 'unanswered':case 'retime':{const m=MOVES[t],x=s.visits.find(y=>y.no===d.offerNo);
      if(m.by==='vendor')v();else need(actor.startsWith('technician:'),'WRONG_TECH','Only the assigned technician can respond.',403);
      need(x,'NO_OFFER','No matching offer.');need(x===s.offer||x===s.alt,'STALE_OFFER','This offer has been replaced.',409);
      if(m.by==='tech')need(actor==='technician:'+x.tech,'WRONG_TECH','Only the assigned technician can respond.',403);need(x.status===m.from,'OFFER_STATE','This offer cannot receive that response.');
      const name=staff[x.tech],acc=s.alt===x?s.offer:null;
      if(t==='counter'||t==='retime'){need(Object.hasOwn(slots,d.slot)&&d.slot!==x.slot,'BAD_SLOT','Choose a different available window.');
        if(acc)need(slotHours[d.slot]<slotHours[acc.slot],'NOT_EARLIER','Only a window earlier than the confirmed visit helps.');
        const from=x.slot;step(x,t,{slot:d.slot});
        if(t==='retime'){x.slot=d.slot;mark('Desk moved offer '+x.no+': '+slots[from]+' → '+slots[d.slot]+'. Awaiting explicit acceptance.');break}
        const rule='within the '+policy.serviceHours+'-hour service window';
        if(slotHours[d.slot]<=policy.serviceHours){x.slot=d.slot;step(x,'agree',{slot:d.slot,rule});settle(x);mark(name+' asked for '+slots[d.slot]+' instead of '+slots[from]+'. Agreed by policy ('+rule+'); awaiting explicit acceptance.');break}
        step(x,'refer',{slot:d.slot,rule:'outside the '+policy.serviceHours+'-hour service window'});const why=name+' offered '+slots[d.slot]+' instead of '+slots[from]+', outside the '+policy.serviceHours+'-hour service window. Desk decision.';
        // Never overwrite (and so never let settle() erase) a reason the desk or the agent raised for something else.
        if(!s.escalation||s.escalation===x.referred)s.escalation=x.referred=why;mark(why);break}
      // The technician picked up the call: recorded, nothing committed.
      if(t==='answered'){step(x,t);mark(name+' answered the call about offer '+x.no+'.');break}
      step(x,t);x.status=m.to;if(t==='accept')settle(x);
      if(t==='withdraw')s.proof=null;
      if(acc&&t==='accept'){acc.status='released';step(acc,'release',{for:x.no});s.part=s.proof=null;mark(name+' accepted inspection '+x.no+' for '+slots[x.slot]+'. '+staff[acc.tech]+"'s "+slots[acc.slot]+' visit is released.');break}
      if(acc){mark(name+(t==='unanswered'?' did not answer.':' declined the earlier visit.')+' '+staff[acc.tech]+', '+slots[acc.slot]+', stays confirmed.');break}
      mark(t==='unanswered'?'No answer. No technician commitment recorded.':name+' '+x.status+' inspection '+x.no+' for '+slots[x.slot]+'.');break}
    case 'part':{technician(actor,s);inspection();need(typeof d.available==='boolean','BAD_PART','Specify confirmed part availability.');s.part={available:d.available};s.proof=null;mark(profiles[s.profile].part+': '+(d.available?'available':'unavailable; tomorrow estimated only')+'.');break}
    case 'quote':v();inspection();need(s.coverage.ref==='S-07 §4','COVERED_REPAIR','Do not charge for a repair covered by the active warranty.');need(str(d.scope,120),'BAD_SCOPE','Describe the proposed work.');s.quote={no:++s.quoteNo,sen:cleanTerms(d.sen),scope:d.scope.trim(),assetVersion:s.assetVersion};s.approval=null;s.proof=null;mark('Quote Q'+s.quote.no+' issued for RM'+(s.quote.sen/100).toFixed(2)+'. Fresh approval required.');break;
    case 'approve':v();need(s.quote&&s.quote.no===d.quoteNo&&d.sen===s.quote.sen&&d.scope===s.quote.scope,'TERMS_CHANGED','Approval does not match current quote, amount and scope.',409);need(!s.approval,'ALREADY_APPROVED','This quote is already approved.');s.approval={quoteNo:s.quote.no,assetVersion:s.assetVersion};mark('Manager approved Q'+s.quote.no+' exactly as issued. No charge collected.');break;
    case 'callback':v();s.callback={rev:s.rev+1,lines:callbackLines(s)};mark('Simulated customer callback: '+s.callback.lines.join(' '));break;
    case 'work':{technician(actor,s);inspection();need(s.part?.available&&s.approval&&s.quote?.no===s.approval.quoteNo,'NOT_READY','Confirmed available part and approved current quote required.');need(str(d.evidence),'EVIDENCE','Provide a service completion observation.');s.proof=d.evidence.trim();mark('Technician evidence: '+s.proof);break}
    case 'confirm':cust();need(s.proof,'NO_PROOF','Technician evidence is required before customer sign-off.');s.closed=true;mark('Customer independently confirmed restoration.');break;
    case 'reopen':cust();need(s.closed,'NOT_CLOSED','Only a verified closed case can be reopened.');s.closed=false;s.proof=s.approval=s.quote=s.part=null;s.visits=[];s.escalation=null;mark('Customer reported the issue recurred. New service acceptance required.');break;
    case 'escalate':v();need(str(d.reason),'REASON','Supply a reason for human review.');s.escalation=d.reason.trim();mark('Human review: '+s.escalation);break;
    default:fail('UNKNOWN','Action not supported.')
  }
  views(s);s.rev++;return {state:s,note}
}
export function phase(s){return s.closed?'Verified closed':s.proof?'Awaiting customer':s.escalation?'Needs human review':s.quote&&!s.approval?'Approval required':s.alt?'Asking for an earlier visit':s.offer?.status==='accepted'?'Inspection accepted':s.offer?.status==='pending'?'Awaiting technician':s.coverage?'Ready to dispatch':s.serial?'Review warranty':s.reported?'Verify asset':'Awaiting report'}
