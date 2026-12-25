// Pure service domain. Monetary values are integer MYR sen. No calls or payments.
export const profiles = {
  cold:{label:'Commercial refrigeration',asset:'Walk-in chiller',trade:'Commercial cooling',part:'Evaporator fan',site:'Kopi Selatan · Bangsar',fault:'Walk-in chiller temperature is rising during lunch service.'},
  retail:{label:'Retail IT / POS',asset:'Till terminal',trade:'Retail systems',part:'Terminal PSU',site:'Kedai Ria · Sentul',fault:'Checkout terminal does not start before opening.'},
  building:{label:'Property HVAC',asset:'Air handler',trade:'Building HVAC',part:'Fan drive',site:'Meranti Offices · PJ',fault:'Air handler has stopped during operating hours.'},
  industrial:{label:'Industrial service',asset:'Monitoring gateway',trade:'Industrial monitoring',part:'Interface module',site:'Maju Works · Shah Alam',fault:'Gateway is offline; plant readings are unavailable.'}
};
export const staff = {iman:'Iman Rahman',mei:'Mei Tan',kai:'Kai Lee'};
export const slots = {tonight:'Today, 9:00 pm MYT',tomorrow:'Tomorrow, 10:00 am MYT'};
export const roles=['vendor','technician:iman','technician:mei','technician:kai','customer'];
export class Refusal extends Error {constructor(code,message,status=422){super(message);this.code=code;this.status=status}}
function fail(code,msg,status){throw new Refusal(code,msg,status)}
function need(test,code,message,status){if(!test)fail(code,message,status)}
function str(x,max=220){return typeof x==='string' && x.trim().length>0 && x.length<=max}
function technician(actor,s){const id=actor.split(':')[1];need(actor.startsWith('technician:') && s.offer?.tech===id,'WRONG_TECH','Only the assigned technician can respond.',403);return id}
function seeded(p){return {initial:p+'-8801',correct:p+'-8807'}}
export function fresh(profile='cold'){need(Object.hasOwn(profiles,profile),'BAD_PROFILE','Unknown service profile.');return {profile,rev:0,reported:false,serial:null,assetVersion:0,coverage:null,offer:null,offerNo:0,quote:null,quoteNo:0,approval:null,part:null,proof:null,closed:false,callback:null,escalation:null}}
export function serials(s){return seeded(s.profile.toUpperCase())}
function cleanTerms(n){need(Number.isSafeInteger(n)&&n>0&&n<=10000000,'BAD_AMOUNT','Enter a positive charge in MYR sen.');return n}
export function callbackLines(s){let l=[]; const p=profiles[s.profile];
  if(s.serial)l.push('Asset: '+s.serial+'. '+(s.coverage?.label||'Warranty has not been checked')+'.');
  if(s.offer?.status==='accepted')l.push(staff[s.offer.tech]+' accepted an inspection: '+slots[s.offer.slot]+'.');else l.push('No inspection appointment is confirmed.');
  if(s.quote)l.push('Repair quote: RM'+(s.quote.sen/100).toFixed(2)+'. '+(s.approval?.quoteNo===s.quote.no?'Approved for this quote only; no payment collected.':'Fresh manager approval is pending.'));
  if(s.part)l.push(s.part.available?p.part+' is marked available.':p.part+' is unavailable. Earliest estimate: tomorrow, not a delivery promise.');
  l.push(s.closed?'Customer verified restoration; case closed.':s.proof?'Technician reported restoration; customer confirmation pending.':'Repair is not confirmed complete.');
  return l}
export function transition(prev,actor,cmd){const s=structuredClone(prev);const t=cmd.type;const d=cmd.data??{};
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
    case 'serial':{v();const ids=serials(s);need([ids.initial,ids.correct].includes(d.serial),'UNKNOWN_ASSET','Serial is not in the vendor asset register.');need(s.serial!==d.serial,'NO_CHANGE','This serial is already selected.');s.serial=d.serial;s.assetVersion++;s.coverage=s.offer=s.part=s.quote=s.approval=s.proof=null;s.escalation=null;mark('Verified '+s.serial+'; prior asset-dependent decisions no longer apply.');break}
    case 'coverage':v();checkSerial();need(!s.coverage,'ALREADY_CHECKED','Coverage is already recorded.');{const included=s.serial===serials(s).initial;s.coverage={ref:included?'W-12 §2':'S-07 §4',label:included?'Parts and labour covered':'Inspection covered; parts billed separately',assetVersion:s.assetVersion};mark(s.coverage.label+' · '+s.coverage.ref);}break;
    case 'offer':v();need(s.coverage,'NO_COVERAGE','Review the applicable warranty first.');need(!s.offer||['declined','unanswered','withdrawn'].includes(s.offer.status),'OFFER_ACTIVE','Another offer or inspection is still active.');need(['iman','mei'].includes(d.tech),'QUALIFICATION','This technician lacks the required service qualification.');need(Object.hasOwn(slots,d.slot),'BAD_SLOT','Choose an available visit window.');s.offer={no:++s.offerNo,tech:d.tech,slot:d.slot,status:'pending',assetVersion:s.assetVersion};s.escalation=null;mark('Offered inspection to '+staff[d.tech]+' for '+slots[d.slot]+'. Awaiting explicit acceptance.');break;
    case 'accept':case 'decline':case 'withdraw':{technician(actor,s);need(d.offerNo===s.offer.no,'STALE_OFFER','This offer has been replaced.',409);need(s.offer.status===(t==='withdraw'?'accepted':'pending'),'OFFER_STATE','This offer cannot receive that response.');s.offer.status={accept:'accepted',decline:'declined',withdraw:'withdrawn'}[t];if(t==='withdraw')s.proof=null;mark(staff[s.offer.tech]+' '+s.offer.status+' inspection '+s.offer.no+'.');break}
    case 'unanswered':v();need(s.offer?.status==='pending'&&d.offerNo===s.offer.no,'NO_OFFER','No matching pending offer.');s.offer.status='unanswered';mark('No answer. No technician commitment recorded.');break;
    case 'part':{technician(actor,s);inspection();need(typeof d.available==='boolean','BAD_PART','Specify confirmed part availability.');s.part={available:d.available};s.proof=null;mark(profiles[s.profile].part+': '+(d.available?'available':'unavailable; tomorrow estimated only')+'.');break}
    case 'quote':v();inspection();need(s.coverage.ref==='S-07 §4','COVERED_REPAIR','Do not charge for a repair covered by the active warranty.');need(str(d.scope,120),'BAD_SCOPE','Describe the proposed work.');s.quote={no:++s.quoteNo,sen:cleanTerms(d.sen),scope:d.scope.trim(),assetVersion:s.assetVersion};s.approval=null;s.proof=null;mark('Quote Q'+s.quote.no+' issued for RM'+(s.quote.sen/100).toFixed(2)+'. Fresh approval required.');break;
    case 'approve':v();need(s.quote&&s.quote.no===d.quoteNo&&d.sen===s.quote.sen&&d.scope===s.quote.scope,'TERMS_CHANGED','Approval does not match current quote, amount and scope.',409);need(!s.approval,'ALREADY_APPROVED','This quote is already approved.');s.approval={quoteNo:s.quote.no,assetVersion:s.assetVersion};mark('Manager approved Q'+s.quote.no+' exactly as issued. No charge collected.');break;
    case 'callback':v();s.callback={rev:s.rev+1,lines:callbackLines(s)};mark('Simulated customer callback: '+s.callback.lines.join(' '));break;
    case 'work':{technician(actor,s);inspection();need(s.part?.available&&s.approval&&s.quote?.no===s.approval.quoteNo,'NOT_READY','Confirmed available part and approved current quote required.');need(str(d.evidence),'EVIDENCE','Provide a service completion observation.');s.proof=d.evidence.trim();mark('Technician evidence: '+s.proof);break}
    case 'confirm':cust();need(s.proof,'NO_PROOF','Technician evidence is required before customer sign-off.');s.closed=true;mark('Customer independently confirmed restoration.');break;
    case 'reopen':cust();need(s.closed,'NOT_CLOSED','Only a verified closed case can be reopened.');s.closed=false;s.proof=s.offer=s.approval=s.quote=s.part=null;s.escalation=null;mark('Customer reported the issue recurred. New service acceptance required.');break;
    case 'escalate':v();need(str(d.reason),'REASON','Supply a reason for human review.');s.escalation=d.reason.trim();mark('Human review: '+s.escalation);break;
    default:fail('UNKNOWN','Action not supported.')
  }
  s.rev++;return {state:s,note}
}
export function phase(s){return s.closed?'Verified closed':s.proof?'Awaiting customer':s.escalation?'Needs human review':s.quote&&!s.approval?'Approval required':s.offer?.status==='accepted'?'Inspection accepted':s.offer?.status==='pending'?'Awaiting technician':s.coverage?'Ready to dispatch':s.serial?'Review warranty':s.reported?'Verify asset':'Awaiting report'}
