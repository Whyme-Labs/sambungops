// Browser call to the SambungOps agent via the Twilio Voice SDK (global Twilio from /vendor/twilio.min.js).
const $=id=>document.getElementById(id);
let device,call,session,customer,timer;
const status=(t,bad=false)=>{$('status').textContent=t;$('notice').hidden=!bad;if(bad)$('notice').textContent=t};
const li=t=>{const e=document.createElement('li');e.textContent=t;return e};
async function poll(){
 try{
  if(!customer){const r=await fetch('/api/web-call?session='+session);if(r.status===200){const d=await r.json();customer=d.customer;$('vendor').href='/desk#access='+d.vendor;$('customer').href='/desk#access='+d.customer;$('mei').href='/tech#access='+d.mei;$('iman').href='/tech#access='+d.iman;$('links').hidden=false}}
  if(customer){const r=await fetch('/api/case',{headers:{authorization:'Bearer '+customer}});if(r.ok){const v=await r.json();$('phase').textContent=v.status;$('lines').replaceChildren(...v.lines.map(li))}}
 }catch{}
}
function stop(msg,bad){clearInterval(timer);timer=setInterval(poll,5000);setTimeout(()=>clearInterval(timer),20000);poll();call=null;device?.destroy();device=null;$('call').disabled=false;$('hang').disabled=true;status(msg,bad)}
$('call').onclick=async()=>{
 $('call').disabled=true;status('Getting a demo line…');customer=null;$('links').hidden=true;$('lines').replaceChildren();$('phase').textContent='No case yet';
 try{
  const r=await fetch('/api/voice-token',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});const d=await r.json();
  if(!r.ok)return stop(d.error||'Could not get a line.',true);
  session=d.session;device=new Twilio.Device(d.token,{codecPreferences:['opus','pcmu'],closeProtection:true});
  // Token or account errors arrive on the device, not the call; without this the page hangs on "Getting a demo line…".
  device.on('error',e=>stop('The demo line is unavailable right now ('+(e?.code||'error')+'). Please try again later.',true));
  call=await device.connect({params:{session,lang:navigator.language}});status('Connecting…');$('hang').disabled=false;
  call.on('accept',()=>{status('Connected. Speak after the greeting.');clearInterval(timer);timer=setInterval(poll,1500)});
  call.on('disconnect',()=>stop('Call ended.'));call.on('cancel',()=>stop('Call ended.'));
  call.on('error',e=>stop('Call failed: '+(e?.message||e?.code),true));
 }catch(e){stop('Call failed: '+(e?.message||e),true)}
};
$('hang').onclick=()=>call?.disconnect();
