// Local simulator only. No public Twilio webhooks, external speech model or audio capture.
// Deliberately small grammar: ambiguous replies never produce a command.
export function proposeTurn({role,view,utterance,final=true,turnId}) {
 const text=String(utterance||'').trim(), s=view.state||view;
 if(!final)return {kind:'wait',message:'Partial transcript. Waiting for the caller to finish.'};
 if(text.length>220||!text||!/^SIM-[a-zA-Z0-9_-]{1,56}$/.test(turnId||''))return {kind:'clarify',message:'A valid simulated final turn and turn ID are required.'};
 const normalized=text.toLowerCase().replace(/[.!?]$/,'').trim();let type,data={};
 if(role==='vendor' && /^(correct|verify) serial [a-z]+-\d{4}$/.test(normalized)){type='serial';data={serial:normalized.split(' ').at(-1).toUpperCase()}}
 if(role.startsWith('technician:')&&s.offer){
  const reply=normalized.match(/^i (accept|decline|withdraw) inspection offer (\d+)$/);
  if(reply){type=reply[1];data={offerNo:Number(reply[2])}}
 }
 if(role==='customer' && normalized==='i confirm the equipment is working again')type='confirm';
 if(!type)return {kind:'clarify',message:'No commitment recorded. Ask for the exact serial, offer number, or explicit restoration confirmation.'};
 return {kind:'proposal',message:'Proposed '+type+'. Review before applying.',cmd:{id:turnId,type,data,expectedRev:s.rev}};
}
