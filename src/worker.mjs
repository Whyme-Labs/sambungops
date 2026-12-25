// Cloudflare adapter: static assets serve the pages; /api/* and /twilio/* go to one Durable Object ("desk")
// that holds the case ledger in its SQLite storage and the in-memory call state (tickets, live calls, sockets).
import {DurableObject} from 'cloudflare:workers';
import {Ledger} from './ledger.mjs';
import {createApp} from './app.mjs';
import schema from '../schema.sql';
export class Desk extends DurableObject{
 constructor(ctx,env){super(ctx,env);const sql=ctx.storage.sql;
  for(const s of schema.split(';'))if(s.trim()&&!/^\s*PRAGMA/i.test(s))sql.exec(s);
  this.app=createApp(new Ledger({get:(q,...a)=>sql.exec(q,...a).toArray()[0],all:(q,...a)=>sql.exec(q,...a).toArray(),run:(q,...a)=>{sql.exec(q,...a)},tx:f=>ctx.storage.transactionSync(f)}),env)}
 fetch(req){
  if(req.headers.get('upgrade')?.toLowerCase()!=='websocket')return this.app.fetch(req);
  const u=new URL(req.url),open=this.app.relay(u.pathname+u.search,req.headers.get('x-twilio-signature'));
  if(!open)return new Response('Forbidden',{status:403});
  const [client,server]=Object.values(new WebSocketPair());server.accept();
  const h=open({send:o=>{try{server.send(JSON.stringify(o))}catch{}},close:()=>{try{server.close(1000)}catch{}}});
  server.addEventListener('message',e=>h.message(String(e.data)));
  server.addEventListener('close',()=>h.close());server.addEventListener('error',()=>h.close());
  return new Response(null,{status:101,webSocket:client})}
}
export default {fetch(req,env){const p=new URL(req.url).pathname;
 if(p.startsWith('/api/')||p.startsWith('/twilio/'))return env.DESK.get(env.DESK.idFromName('desk')).fetch(req);
 return env.ASSETS.fetch(req)}};
