import test from 'node:test';
import assert from 'node:assert/strict';
import {transition,fresh,callbackLines,phase,Refusal,slotHours,policy,MOVES} from '../src/engine.mjs';

// Drive the pure engine: a verified, covered case with a pending offer to Mei for tonight.
function ready(){let s=fresh('cold');const go=(actor,type,data={})=>{s=transition(s,actor,{type,data,expectedRev:s.rev}).state;return s};
 go('customer','report');go('vendor','serial',{serial:'COLD-8807'});go('vendor','coverage');go('vendor','offer',{tech:'mei',slot:'tonight'});
 return {go,get s(){return s},refused:(actor,type,data,code)=>assert.throws(()=>go(actor,type,data),e=>e instanceof Refusal&&e.code===code)}}

test('counter-offer: policy agrees a time inside the service window, refers a later one to the desk; acceptance stays explicit',()=>{
 const c=ready();
 c.refused('technician:iman','counter',{offerNo:1,slot:'tomorrow'},'WRONG_TECH');
 c.go('technician:mei','counter',{offerNo:1,slot:'later'});
 assert.equal(c.s.offer.slot,'tonight','a time outside the window is never agreed');assert.match(c.s.escalation,/outside the 24-hour service window/);
 c.go('technician:mei','counter',{offerNo:1,slot:'tomorrow'});
 assert.equal(c.s.offer.status,'pending','moving the time is not an acceptance');assert.equal(c.s.offer.slot,'tomorrow');
 c.go('technician:mei','answered',{offerNo:1});assert.equal(c.s.offer.status,'pending');
 assert.deepEqual(c.s.offer.trail.map(x=>[x.by,x.move,x.slot]).filter(x=>x[1]!=='answered'),[['vendor','offer','tonight'],['technician:mei','counter','later'],['technician:mei','refer','later'],['technician:mei','counter','tomorrow'],['technician:mei','agree','tomorrow']]);
 assert.match(callbackLines(c.s).join(' '),/No inspection appointment is confirmed/);
 c.refused('technician:mei','retime',{offerNo:1,slot:'later'},'ROLE');
 // A referral never overwrites, and so can never erase, a reason the desk raised.
 const d=ready();d.go('vendor','escalate',{reason:'Customer disputes the warranty.'});d.go('technician:mei','counter',{offerNo:1,slot:'later'});
 assert.equal(d.s.escalation,'Customer disputes the warranty.');d.go('technician:mei','accept',{offerNo:1});assert.equal(d.s.escalation,'Customer disputes the warranty.');
 c.go('technician:mei','accept',{offerNo:1});
 assert.match(callbackLines(c.s).join(' '),/Mei Tan accepted an inspection: Tomorrow, 10:00 am MYT/);
});

test('earlier visit: a second technician is asked while the first stays confirmed; accept releases, decline keeps',()=>{
 const c=ready();c.go('technician:mei','counter',{offerNo:1,slot:'tomorrow'});c.go('technician:mei','accept',{offerNo:1});
 c.refused('vendor','offer',{tech:'iman',slot:'later'},'NOT_EARLIER');
 c.refused('vendor','offer',{tech:'mei',slot:'tonight'},'QUALIFICATION');
 c.go('vendor','offer',{tech:'iman',slot:'tonight'});
 assert.equal(phase(c.s),'Asking for an earlier visit');
 assert.match(callbackLines(c.s).join(' '),/Mei Tan accepted an inspection: Tomorrow.*Iman Rahman has been asked for an earlier visit, Today, 9:00 pm MYT. Not confirmed/);
 c.refused('technician:mei','accept',{offerNo:2},'WRONG_TECH');
 c.refused('technician:iman','counter',{offerNo:2,slot:'tomorrow'},'NOT_EARLIER');
 c.go('technician:iman','decline',{offerNo:2});
 assert.equal(c.s.offer.tech,'mei');assert.equal(c.s.alt,null);
 c.go('vendor','offer',{tech:'iman',slot:'tonight'});c.go('technician:iman','accept',{offerNo:3});
 assert.equal(c.s.offer.tech,'iman');assert.equal(c.s.offer.slot,'tonight');
 assert.equal(c.s.released.no,1);assert.equal(c.s.released.trail.at(-1).move,'release');
 assert.match(callbackLines(c.s).join(' '),/Iman Rahman accepted an inspection: Today, 9:00 pm MYT/);
 c.refused('technician:mei','part',{available:true},'WRONG_TECH');
 c.refused('technician:mei','withdraw',{offerNo:1},'STALE_OFFER');
});

// Exhaustive check of the visit-commitment rules: every reachable state from a covered case, every actor, every
// move, any number of offers. Invariants are checked on each state and on each step (prev -> next). States are
// told apart by their live visits only: a visit that is neither current nor an open request never changes again.
test('model check: every reachable visit state keeps the commitment rules',()=>{
 const slotIds=Object.keys(slotHours);
 let s0=fresh('cold');for(const [a,type,data] of [['customer','report'],['vendor','serial',{serial:'COLD-8807'}],['vendor','coverage']])s0=transition(s0,a,{type,data,expectedRev:s0.rev}).state;
 const key=s=>JSON.stringify([s.offer,s.alt].map(x=>x&&[x.tech,x.slot,x.status]).concat(!!s.escalation));
 const seen=new Set([key(s0)]),queue=[s0],actors=['vendor','customer','technician:iman','technician:mei','technician:kai'];let edges=0;
 for(let i=0;i<queue.length;i++){const prev=queue[i],cmds=[];
  for(const tech of ['iman','mei','kai'])for(const slot of slotIds)cmds.push({type:'offer',data:{tech,slot}});
  for(let no=1;no<=prev.offerNo;no++)for(const type of Object.keys(MOVES))for(const slot of ['counter','retime'].includes(type)?slotIds:[undefined])cmds.push({type,data:{offerNo:no,slot}});
  for(const actor of actors)for(const c of cmds){let next;try{next=transition(prev,actor,{...c,expectedRev:prev.rev}).state}catch(e){if(e instanceof Refusal)continue;throw e}edges++;
   const was=no=>prev.visits.find(x=>x.no===no);
   assert.ok(next.visits.filter(x=>x.status==='accepted').length<=1,'at most one confirmed visit');
   if(next.alt)assert.ok(next.offer.status==='accepted'&&next.alt.tech!==next.offer.tech&&slotHours[next.alt.slot]<slotHours[next.offer.slot],'an open request is only ever for an earlier visit by someone else');
   for(const x of next.visits){const p=was(x.no);
    assert.ok(['iman','mei'].includes(x.tech),'only qualified technicians are offered visits');
    if(x.status==='accepted'&&p?.status!=='accepted')assert.ok(c.type==='accept'&&actor==='technician:'+x.tech&&c.data.offerNo===x.no,'only the named technician accepting makes a visit confirmed');
    if(p&&x.slot!==p.slot){assert.ok(p.status==='pending'&&x.status==='pending','a time only moves before acceptance');
     assert.ok(c.type==='retime'&&actor==='vendor'||c.type==='counter'&&slotHours[x.slot]<=policy.serviceHours,'the agent only agrees times inside the service window; the desk can retime')}
    if(x.status==='released'&&p?.status!=='released')assert.ok(c.type==='accept'&&next.offer.status==='accepted'&&slotHours[next.offer.slot]<slotHours[x.slot],'a visit is released only when an earlier one is accepted')}
   const k=key(next);if(!seen.has(k)){seen.add(k);queue.push(next)}}}
 console.log('# model check: '+seen.size+' states, '+edges+' steps');assert.ok(seen.size>50);
});
