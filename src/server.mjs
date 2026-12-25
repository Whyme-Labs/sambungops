import http from 'node:http';
import {readFileSync,mkdirSync} from 'node:fs';
import {Store} from './store.mjs';
import {profiles,Refusal} from './engine.mjs';
import {accept} from './ws.mjs';
import {randomBytes} from 'node:crypto';
// ponytail: in-memory tickets, single process only; move to the DB if the relay is scaled out.
const tickets=new Map();
const takeTicket=t=>{const v=tickets.get(t);tickets.delete(t);for(const [k,x] of tickets)if(x.exp<Date.now())tickets.delete(k);return v&&v.exp>=Date.now()?v:null};
import {CallSession,validSignature,twiml,claudeInterpreter,interpret} from './relay.mjs';
const TOKEN=process.env.TWILIO_AUTH_TOKEN,PUBLIC=(process.env.PUBLIC_URL||'').replace(/\/$/,''),UNSIGNED=process.env.SAMBUNG_UNSIGNED_DEV==='1';
const interp=process.env.ANTHROPIC_API_KEY?claudeInterpreter(process.env.ANTHROPIC_API_KEY):interpret;
const signed=(url,params,sig)=>UNSIGNED||(!!TOKEN&&!!PUBLIC&&validSignature(TOKEN,url,params,sig));
const here=new URL('../',import.meta.url);mkdirSync(new URL('data/',here),{recursive:true});
const store=new Store(process.env.SAMBUNG_DB||new URL('data/demo.sqlite',here).pathname);
const asset={'/':['public/index.html','text/html'],'/style.css':['public/style.css','text/css'],'/ui.mjs':['public/ui.mjs','text/javascript'],'/src/demo.mjs':['src/demo.mjs','text/javascript'],'/src/voice.mjs':['src/voice.mjs','text/javascript'],'/src/engine.mjs':['src/engine.mjs','text/javascript']};
const server=http.createServer(async (req,res)=>{const send=(code,v,mime='application/json')=>{res.writeHead(code,{'Content-Type':mime+'; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; object-src 'none'; frame-ancestors 'none'"});res.end(mime==='application/json'?JSON.stringify(v):v)};
try{const p=req.url.split('?')[0];if(req.method==='GET'&&Object.hasOwn(asset,p)){const [f,m]=asset[p];return send(200,readFileSync(new URL(f,here)),m)}
const body=async()=>{if(req.headers['content-type']!=='application/json')throw new Refusal('CONTENT','JSON requests only.',415);let text='';for await(const part of req){text+=part;if(text.length>8192)throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}try{return JSON.parse(text)}catch{throw new Refusal('BAD_JSON','Invalid JSON.',400)}};
if(req.method==='POST'&&p==='/api/demo'){const b=await body();return send(201,store.create(b.profile??'cold'))}
if(req.method==='POST'&&p==='/twilio/voice'){let text='';for await(const part of req){text+=part;if(text.length>16384)throw new Refusal('TOO_LARGE','Request exceeds limit.',413)}const params=Object.fromEntries(new URLSearchParams(text));if(!signed(PUBLIC+req.url,params,req.headers['x-twilio-signature']))throw new Refusal('SIGNATURE','Invalid Twilio signature.',403);const ticket=randomBytes(18).toString('hex');tickets.set(ticket,{callSid:params.CallSid,exp:Date.now()+60000});res.writeHead(200,{'Content-Type':'text/xml','Cache-Control':'no-store'});return res.end(twiml((PUBLIC||'http://'+req.headers.host).replace(/^http/,'ws')+'/twilio/relay?ticket='+ticket))}
if(p==='/api/case'&&req.method==='GET'){return send(200,store.view(store.auth((req.headers.authorization||'').replace(/^Bearer /,''))))}
if(p==='/api/event'&&req.method==='POST'){const ctx=store.auth((req.headers.authorization||'').replace(/^Bearer /,''));const applied=store.apply(ctx,await body());return send(200,{...applied,view:store.view(ctx)})}
send(404,{error:'Not found'})}catch(e){if(!(e instanceof Refusal))console.error(e);send(e.status||500,{code:e.code||'INTERNAL',error:e.status?e.message:'Request failed.'})}});
server.on('upgrade',(req,socket)=>{socket.on('error',()=>socket.destroy());const [p,q]=req.url.split('?');const ticket=p==='/twilio/relay'&&signed(PUBLIC.replace(/^http/,'ws')+req.url,{},req.headers['x-twilio-signature'])&&takeTicket(new URLSearchParams(q).get('ticket'));if(!ticket){socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');return}
 const call=new CallSession(store,{interpret:interp});let chain=Promise.resolve();
 const peer=accept(req,socket,text=>{chain=chain.then(async()=>{let msg;try{msg=JSON.parse(text)}catch{return}if(msg.type==='setup'&&!call.callSid&&msg.callSid!==ticket.callSid){peer.close();return}const out=await call.handle(msg);if(msg.type==='setup')console.log('Call '+call.callSid+' -> case '+call.caseId+(process.env.SAMBUNG_PRINT_LINKS==='1'?' vendor desk: /#access='+call.links.vendor:''));for(const m of out){peer.send(m);if(m.type==='end')setTimeout(()=>peer.close(),5000)}}).catch(e=>{console.error(e);peer?.send({type:'text',token:'Sorry, the service desk had a problem. Nothing new was confirmed. A person will call you back.',last:true})})})});
server.listen(Number(process.env.PORT||4178),'127.0.0.1',()=>console.log('SambungOps demo: http://127.0.0.1:'+server.address().port));
