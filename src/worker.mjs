// Cloudflare transport candidate. Deliberately disabled unless a synthetic preview
// is explicitly enabled. Do not expose this demonstration as a production service.
import {fresh,transition,roles,Refusal} from './engine.mjs';
import {project} from './project.mjs';
const headers={'Content-Type':'application/json','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const json=(s,x)=>new Response(JSON.stringify(x),{status:s,headers});
const rand=()=>crypto.randomUUID();
const fail=(code,message,status)=>{throw new Refusal(code,message,status)};
async function parse(req){if(req.headers.get('content-type')!=='application/json')fail('CONTENT','JSON only.',415);const reader=req.body?.getReader();if(!reader)fail('BAD_JSON','Body required.',400);
 const decoder=new TextDecoder();let size=0,body='';for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();fail('TOO_LARGE','Request exceeds limit.',413)}body+=decoder.decode(value,{stream:true})}
 try{return JSON.parse(body+decoder.decode())}catch{fail('BAD_JSON','Invalid JSON.',400)}}
async function load(db,c){const row=await db.prepare('SELECT state FROM events WHERE tenant=? AND case_id=? ORDER BY rev DESC LIMIT 1').bind(c.tenant,c.id).first();
 return row?JSON.parse(row.state):fresh((await db.prepare('SELECT profile FROM cases WHERE tenant=? AND id=?').bind(c.tenant,c.id).first()).profile)}
async function view(db,c){const s=await load(db,c);
 const events=c.role==='vendor'?(await db.prepare('SELECT rev,key as correlation,actor,note,at FROM events WHERE tenant=? AND case_id=? AND rev<=? ORDER BY rev').bind(c.tenant,c.id,s.rev).all()).results:undefined;
 return project(s,c.role,events)}
export default {async fetch(req,env){if(env.SYNTHETIC_PREVIEW!=='enabled')return json(503,{error:'Synthetic preview is disabled.'});const path=new URL(req.url).pathname;try{
 if(!path.startsWith('/api/'))return env.ASSETS.fetch(req);
 const db=env.DB;
 if(path==='/api/demo'&&req.method==='POST'){const b=await parse(req);const profile=b.profile??'cold';fresh(profile);const id=rand(),tenant='demo-vendor',links={};const batch=[db.prepare('INSERT INTO cases VALUES(?,?,?)').bind(tenant,id,profile)];
 for(const role of roles){const token=rand()+rand();links[role]=token;batch.push(db.prepare('INSERT INTO capabilities VALUES(?,?,?,?)').bind(token,tenant,id,role))}await db.batch(batch);return json(201,{id,links})}
 const token=(req.headers.get('authorization')||'').replace(/^Bearer /,'');const ctx=await db.prepare('SELECT case_id AS id,tenant,role FROM capabilities WHERE token=?').bind(token).first();if(!ctx)fail('UNAUTHORIZED','Invalid demo access link.',403);
 if(path==='/api/case'&&req.method==='GET')return json(200,await view(db,ctx));
 if(path==='/api/event'&&req.method==='POST'){const cmd=await parse(req);if(typeof cmd?.id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(cmd.id))fail('BAD_KEY','Invalid event id.',400);
 const body=JSON.stringify([cmd.type,cmd.expectedRev,Object.entries(cmd.data??{}).sort(([a],[b])=>a.localeCompare(b))]);const prior=()=>db.prepare('SELECT actor,body,rev FROM events WHERE tenant=? AND case_id=? AND key=?').bind(ctx.tenant,ctx.id,cmd.id).first();
 const replay=async row=>{if(row.actor!==ctx.role||row.body!==body)fail('KEY_CONFLICT','Event ID belongs to a different action.',409);return json(200,{replay:true,acceptedRev:row.rev,view:await view(db,ctx)})};
 let row=await prior();if(row)return await replay(row);const s=await load(db,ctx);if(cmd.expectedRev!==s.rev){row=await prior();if(row)return await replay(row);fail('STALE','Review the current revision.',409)}
 const out=transition(s,ctx.role,cmd);try{await db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?)').bind(ctx.tenant,ctx.id,out.state.rev,cmd.id,ctx.role,body,JSON.stringify(out.state),out.note,new Date().toISOString()).run()}catch(e){row=await prior();if(row)return await replay(row);if((await load(db,ctx)).rev!==s.rev)fail('STALE','A concurrent action committed first.',409);throw e}
 return json(200,{replay:false,acceptedRev:out.state.rev,view:await view(db,ctx)})}
 return json(404,{error:'Not found'})}catch(e){return json(e instanceof Refusal?e.status:500,{error:e instanceof Refusal?e.message:'Request failed.',code:e instanceof Refusal?e.code:'INTERNAL'})}}};
