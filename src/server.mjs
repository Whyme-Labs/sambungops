import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {Store} from './store.mjs';
import {profiles,Refusal} from './engine.mjs';
const here=new URL('../',import.meta.url);mkdirSync(new URL('data/',here),{recursive:true});
const store=new Store(process.env.SAMBUNG_DB||new URL('data/demo.sqlite',here).pathname);
const asset={'/':['public/index.html','text/html'],'/style.css':['public/style.css','text/css'],'/ui.mjs':['public/ui.mjs','text/javascript'],'/src/demo.mjs':['src/demo.mjs','text/javascript'],'/src/voice.mjs':['src/voice.mjs','text/javascript'],'/src/engine.mjs':['src/engine.mjs','text/javascript']};
const server=http.createServer(async (req,res)=>{const send=(code,v,mime='application/json')=>{res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(mime==='application/json'?JSON.stringify(v):v)};
try{const p=req.url.split('?')[0];if(req.method==='GET'&&Object.hasOwn(asset,p)){const [f,m]=asset[p];return send(200,readFileSync(new URL(f,here)),m)}
const body=async()=>{if(req.headers['content-type']!=='application/json')throw new Refusal('CONTENT','JSON requests only.',415);let text='';for await(const part of req){text+=part;if(text.length>8192)throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}try{return JSON.parse(text)}catch{throw new Refusal('BAD_JSON','Invalid JSON.',400)}};
if(req.method==='POST'&&p==='/api/demo'){const b=await body();return send(201,store.create(b.profile??'cold'))}
if(p==='/api/case'&&req.method==='GET'){return send(200,store.view(store.auth((req.headers.authorization||'').replace(/^Bearer /,''))))}
if(p==='/api/event'&&req.method==='POST'){const ctx=store.auth((req.headers.authorization||'').replace(/^Bearer /,''));const applied=store.apply(ctx,await body());return send(200,{...applied,view:store.view(ctx)})}
send(404,{error:'Not found'})}catch(e){if(!(e instanceof Refusal))console.error(e);send(e.status||500,{code:e.code||'INTERNAL',error:e.status?e.message:'Request failed.'})}});
server.listen(Number(process.env.PORT||4178),'127.0.0.1',()=>console.log('SambungOps demo: http://127.0.0.1:'+server.address().port));
