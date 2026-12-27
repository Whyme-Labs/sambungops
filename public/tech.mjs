// Technician answers desk calls in the browser (Twilio Voice SDK, receive-only token scoped to this case).
const $=id=>document.getElementById(id);
const access=new URLSearchParams(location.hash.slice(1)).get('access');
const NAMES={iman:'Iman Rahman',mei:'Mei Tan'},SLOTS={tonight:'Today, 9:00 pm MYT',tomorrow:'Tomorrow, 10:00 am MYT',later:'Day after tomorrow, 10:00 am MYT'};
let device,call;
const status=(t,bad=false)=>{$('status').textContent=t;$('notice').hidden=!bad;if(bad)$('notice').textContent=t};
const show=(...ids)=>{for(const id of ['duty','answer','reject','hang'])$(id).hidden=!ids.includes(id)};
async function refresh(){
 try{const r=await fetch('/api/case',{headers:{authorization:'Bearer '+access}});if(!r.ok)return;const v=await r.json();
  $('who').textContent=NAMES[v.role.split(':')[1]]||'Technician';
  if(v.offer){$('offer').textContent='Offer '+v.offer.no+': '+v.offer.status;$('detail').textContent=v.asset+' inspection at '+v.site+', '+SLOTS[v.offer.slot]+'.'+(v.part?' Part '+(v.part.available?'available.':'unavailable.'):'')}
  else{$('offer').textContent='No offer assigned';$('detail').textContent=''}
 }catch{}
}
function idle(msg){call=null;show('hang');$('hang').hidden=true;status(msg||'On duty. Waiting for the desk to ring.');refresh()}
$('duty').onclick=async()=>{
 $('duty').disabled=true;status('Going on duty…');
 try{const r=await fetch('/api/tech-voice-token',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+access},body:'{}'});const d=await r.json();
  if(!r.ok){$('duty').disabled=false;return status(d.error||'Could not go on duty.',true)}
  device=new Twilio.Device(d.token,{codecPreferences:['opus','pcmu'],closeProtection:true});
  device.on('registered',()=>{show();idle()});
  device.on('error',e=>status('Line error: '+(e?.message||e?.code),true));
  device.on('incoming',c=>{call=c;show('answer','reject');status('The service desk is calling…');
   const timeout=setTimeout(()=>{if(call===c&&c.status()==='pending'){c.reject();idle('Missed call. Nothing was recorded.')}},30000);
   c.on('accept',()=>{clearTimeout(timeout);show('hang');status('On the call. Listen to the offer, then answer.')});
   c.on('disconnect',()=>{clearTimeout(timeout);idle('Call ended.')});c.on('cancel',()=>{clearTimeout(timeout);idle('The desk hung up.')});c.on('reject',()=>{clearTimeout(timeout);idle('Rejected. Nothing was recorded.')})});
  await device.register();
 }catch(e){$('duty').disabled=false;status('Could not go on duty: '+(e.message||e),true)}
};
$('answer').onclick=()=>call?.accept();
$('reject').onclick=()=>{call?.reject();idle('Rejected. Nothing was recorded.')};
$('hang').onclick=()=>call?.disconnect();
if(!access)status('Open this page from a technician link.',true);else{refresh();setInterval(refresh,4000)}
