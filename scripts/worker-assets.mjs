// Build dist/worker-assets from the same path map the Node server uses, with a _headers file carrying each page's CSP.
import fs from 'node:fs';
import {ASSETS} from '../src/server.mjs';
import {CSP} from '../src/app.mjs';
const root=new URL('../',import.meta.url),out=new URL('dist/worker-assets/',root);
fs.rmSync(out,{recursive:true,force:true});let headers='';
for(const [p,[file,,csp=CSP]] of Object.entries(ASSETS)){
 const name=p==='/'?'index.html':/\.\w+$/.test(p)?p.slice(1):p.slice(1)+'.html',dest=new URL(name,out);
 fs.mkdirSync(new URL('.',dest),{recursive:true});fs.copyFileSync(new URL(file,root),dest);
 headers+=p+'\n  Content-Security-Policy: '+csp+'\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n'}
fs.writeFileSync(new URL('_headers',out),headers);
console.log('Built dist/worker-assets ('+Object.keys(ASSETS).length+' files)');
