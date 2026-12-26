// Compare intent interpreters on test/fixtures/intents.json.
// Baseline grammar always; Clef too when a Cloudflare token with Workers AI access is available
// (CLOUDFLARE_API_TOKEN, else the local wrangler login). Usage: node scripts/eval-intents.mjs [threshold]
import {readFileSync,existsSync} from 'node:fs';import {homedir} from 'node:os';
import {interpret,techIntent,clefInterpreter,clefTechInterpreter} from '../src/relay.mjs';
const cases=JSON.parse(readFileSync(new URL('../test/fixtures/intents.json',import.meta.url)));
const threshold=Number(process.argv[2]||0.9);
const account=readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8').match(/"account_id":"(\w+)"/)[1];
const cfg=homedir()+'/Library/Preferences/.wrangler/config/default.toml';
const token=process.env.CLOUDFLARE_API_TOKEN||(existsSync(cfg)&&readFileSync(cfg,'utf8').match(/oauth_token\s*=\s*"([^"]+)"/)?.[1]);
const lat=[];let errors=0;
const run=async input=>{const t=Date.now();const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+'/ai/run/@cf/cloudflare/clef',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(input)});const d=await r.json();lat.push(Date.now()-t);if(!d.success){errors++;throw Error(JSON.stringify(d.errors))}return d.result.answers};
const PENDING={serial:{kind:'serial',serial:'COLD-8807'},confirm:{kind:'confirm'},open:null};
const commit=(c,x)=>x==='accept'||x==='part-yes'||(x==='yes'&&c.leg==='caller'&&c.ctx!=='open');
async function score(name,f){let ok=0,falseCommit=0,missed=0;const misses=[];
 for(const c of cases){const got=await f(c);if(got===c.want)ok++;else{misses.push(c.leg+'/'+c.ctx+' "'+c.text+'" want '+c.want+' got '+got);if(commit(c,got))falseCommit++;else if(commit(c,c.want))missed++}}
 console.log('\n'+name+': '+ok+'/'+cases.length+' correct, FALSE COMMITS '+falseCommit+', missed commits (agent asks again) '+missed);for(const m of misses)console.log('  - '+m)}
await score('Grammar (current)',async c=>c.leg==='caller'?interpret(c.text).intent:techIntent(c.text));
if(token){const ci=clefInterpreter(run,{threshold,ms:8000}),ti=clefTechInterpreter(run,{threshold,ms:8000});
 await score('Clef (threshold '+threshold+')',async c=>c.leg==='caller'?(await ci(c.text,PENDING[c.ctx])).intent:await ti(c.text,c.ctx==='accepted'));
 const s=lat.sort((a,b)=>a-b);console.log('\nClef round-trip from here (includes network): p50 '+s[s.length>>1]+' ms, p95 '+s[Math.floor(s.length*.95)]+' ms, n='+s.length);if(errors){console.log('WARNING: '+errors+' Clef calls failed and fell back to the grammar (expired token? run `npx wrangler whoami`).');process.exitCode=1}}
else console.log('\n(no Cloudflare token: Clef skipped)');
