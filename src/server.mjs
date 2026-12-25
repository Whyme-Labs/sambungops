// Node adapter: static files from disk, everything else through the shared app (src/app.mjs).
import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {Readable} from 'node:stream';
import {Store} from './store.mjs';
import {accept} from './ws.mjs';
import {createApp,CSP,CALL_CSP} from './app.mjs';
const here=new URL('../',import.meta.url);
// Same map drives scripts/worker-assets.mjs, so both runtimes serve the same files with the same CSP.
export const ASSETS={'/':['public/landing.html','text/html'],'/landing.css':['public/landing.css','text/css'],'/landing.mjs':['public/landing.mjs','text/javascript'],
 '/desk':['public/index.html','text/html'],'/style.css':['public/style.css','text/css'],'/ui.mjs':['public/ui.mjs','text/javascript'],'/src/demo.mjs':['src/demo.mjs','text/javascript'],'/src/voice.mjs':['src/voice.mjs','text/javascript'],'/src/engine.mjs':['src/engine.mjs','text/javascript'],
 '/call':['public/call.html','text/html',CALL_CSP],'/call.mjs':['public/call.mjs','text/javascript'],'/tech':['public/tech.html','text/html',CALL_CSP],'/tech.mjs':['public/tech.mjs','text/javascript'],'/favicon.svg':['public/favicon.svg','image/svg+xml'],'/fonts/newsreader-latin-wght-normal.woff2':['public/fonts/newsreader-latin-wght-normal.woff2','font/woff2'],'/fonts/newsreader-latin-wght-italic.woff2':['public/fonts/newsreader-latin-wght-italic.woff2','font/woff2'],'/fonts/hanken-grotesk-latin-wght-normal.woff2':['public/fonts/hanken-grotesk-latin-wght-normal.woff2','font/woff2'],'/fonts/ibm-plex-mono-latin-500-normal.woff2':['public/fonts/ibm-plex-mono-latin-500-normal.woff2','font/woff2'],'/fonts/OFL.txt':['public/fonts/OFL.txt','text/plain'],
 '/vendor/twilio.min.js':['node_modules/@twilio/voice-sdk/dist/twilio.min.js','text/javascript']};
if(process.argv[1]===new URL(import.meta.url).pathname){
mkdirSync(new URL('data/',here),{recursive:true});
const app=createApp(new Store(process.env.SAMBUNG_DB||new URL('data/demo.sqlite',here).pathname),process.env);
const server=http.createServer(async(req,res)=>{
 const p=req.url.split('?')[0];
 if(req.method==='GET'&&Object.hasOwn(ASSETS,p)){const [f,m,csp=CSP]=ASSETS[p];res.writeHead(200,{'Content-Type':m+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':csp});return res.end(readFileSync(new URL(f,here)))}
 // Fixed base (never the Host header); malformed requests get a 400 instead of crashing the process.
 try{const r=await app.fetch(new Request('http://127.0.0.1:'+server.address().port+req.url,{method:req.method,headers:req.headers,body:req.method==='GET'||req.method==='HEAD'?undefined:Readable.toWeb(req),duplex:'half'}),req.socket.remoteAddress);
  res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}
 catch{if(!res.headersSent)res.writeHead(400,{'Content-Type':'text/plain'});res.end('Bad request')}});
server.on('upgrade',(req,socket)=>{socket.on('error',()=>socket.destroy());const open=app.relay(req.url,req.headers['x-twilio-signature']);if(!open){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
 let h;const peer=accept(req,socket,t=>h.message(t));h=open(peer||{send(){},close(){}});socket.on('close',()=>h.close());if(!peer)h.close()});
server.listen(Number(process.env.PORT||4178),'127.0.0.1',()=>console.log('SambungOps demo: http://127.0.0.1:'+server.address().port));
}
