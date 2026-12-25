// Create a fully offline demo for reviewers. No secrets; entirely synthetic.
import fs from 'node:fs';
const r=p=>fs.readFileSync(new URL('../'+p,import.meta.url),'utf8');
const flat=s=>s.replace(/^import [^\n]+\n/gm,'').replace(/^export /gm,'');
const offline=`
const offlineDB=new Map();let offlinePersistence=true;
try{for(const [k,v] of JSON.parse(localStorage.getItem('sambungops-portable-v1')||'[]'))offlineDB.set(k,v)}catch{offlinePersistence=false}
function saveOffline(){if(offlinePersistence)try{localStorage.setItem('sambungops-portable-v1',JSON.stringify([...offlineDB]))}catch{offlinePersistence=false}}
globalThis.offlineTransport={async call(path,method,token,body){
 if(path==='/api/demo'){const id=crypto.randomUUID();let links={};let rec={state:fresh(body.profile),events:[],links};for(const role of roles)links[role]=crypto.randomUUID();offlineDB.set(id,rec);saveOffline();return {id,links}}
 for(const rec of offlineDB.values()){const role=Object.keys(rec.links).find(r=>rec.links[r]===token);if(!role)continue;
 if(path==='/api/case')return project(rec.state,role,rec.events);
 if(path==='/api/event'){const prev=rec.events.find(e=>e.correlation===body.id);
 if(prev){if(prev.actor!==role||prev.request!==JSON.stringify(body))throw Error('Event ID conflict');return {replay:true}}
 const {state,note}=transition(rec.state,role,body);
 rec.state=state;rec.events.push({actor:role,rev:state.rev,at:new Date().toISOString(),note,correlation:body.id,request:JSON.stringify(body)});saveOffline();return {acceptedRev:state.rev}}
 }throw Error('Invalid local case link. Open a fresh demo.')}};`;
const code=[flat(r('src/engine.mjs')),flat(r('src/project.mjs')),flat(r('src/demo.mjs')),flat(r('src/voice.mjs')),offline,flat(r('public/ui.mjs'))].join('\n');
const html=r('public/index.html').replace('<link rel="stylesheet" href="/style.css">',()=>'<style>'+r('public/style.css')+'</style>').replace('<script type="module" src="/ui.mjs"></script>',()=>'<script type="module">'+code+'</script>').replace('Service recovery desk · Synthetic demo','Service recovery desk · Offline simulation');
fs.mkdirSync(new URL('../dist/',import.meta.url),{recursive:true});
fs.writeFileSync(new URL('../dist/SambungOps-demo.html',import.meta.url),html);
console.log('Built portable review: dist/SambungOps-demo.html');
