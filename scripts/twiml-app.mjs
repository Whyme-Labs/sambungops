// Create or update the TwiML App that routes browser (Voice SDK) calls to {PUBLIC_URL}/twilio/voice.
// Usage: node --env-file=.env scripts/twiml-app.mjs   → prints TWIML_APP_SID to put in .env
const {TWILIO_ACCOUNT_SID:sid,TWILIO_AUTH_TOKEN:token,PUBLIC_URL:pub}=process.env;
if(!sid||!token||!pub){console.error('Need TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, PUBLIC_URL in .env');process.exit(1)}
const NAME='SambungOps browser demo',base='https://api.twilio.com/2010-04-01/Accounts/'+sid+'/Applications';
const auth={authorization:'Basic '+Buffer.from(sid+':'+token).toString('base64')};
const form={FriendlyName:NAME,VoiceUrl:pub.replace(/\/$/,'')+'/twilio/voice',VoiceMethod:'POST'};
const list=await(await fetch(base+'.json?FriendlyName='+encodeURIComponent(NAME),{headers:auth})).json();
const existing=list.applications?.[0];
const res=await fetch(existing?base+'/'+existing.sid+'.json':base+'.json',{method:'POST',headers:{...auth,'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(form)});
const d=await res.json();if(!res.ok){console.error('Twilio error',res.status,d.message);process.exit(1)}
console.log((existing?'Updated':'Created')+' TwiML App → '+form.VoiceUrl+'\nTWIML_APP_SID='+d.sid);
