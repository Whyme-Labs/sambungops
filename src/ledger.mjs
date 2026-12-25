// Runtime-neutral case store. db is {get,all,run,tx}: node:sqlite in store.mjs, Durable Object SQLite in worker.mjs.
import {fresh,transition,Refusal,roles} from './engine.mjs';
import {project} from './project.mjs';
const err=(code,msg,status=400)=>{throw new Refusal(code,msg,status)};
const hex=n=>[...crypto.getRandomValues(new Uint8Array(n))].map(b=>b.toString(16).padStart(2,'0')).join('');
export class Ledger{
 constructor(db){this.db=db}
 create(profile='cold',tenant='demo-vendor'){fresh(profile);const id=hex(6),links={};return this.db.tx(()=>{this.db.run('INSERT INTO cases VALUES(?,?,?)',tenant,id,profile);for(const role of roles){const token=hex(24);this.db.run('INSERT INTO capabilities VALUES(?,?,?,?)',token,tenant,id,role);links[role]=token}return {id,links}})}
 auth(token){return this.db.get('SELECT case_id AS id,tenant,role FROM capabilities WHERE token=?',String(token??''))||err('UNAUTHORIZED','Invalid demo access link.',403)}
 state({tenant,id}){const c=this.db.get('SELECT profile FROM cases WHERE tenant=? AND id=?',tenant,id);if(!c)err('NOT_FOUND','Unknown case.',404);const row=this.db.get('SELECT state FROM events WHERE tenant=? AND case_id=? ORDER BY rev DESC LIMIT 1',tenant,id);return row?JSON.parse(row.state):fresh(c.profile)}
 view(ctx){const s=this.state(ctx);const events=ctx.role==='vendor'?this.db.all('SELECT rev,key as correlation,actor,note,at FROM events WHERE tenant=? AND case_id=? ORDER BY rev ASC',ctx.tenant,ctx.id):undefined;return project(s,ctx.role,events)}
 apply(ctx,cmd){if(!cmd||typeof cmd.id!=='string'||!cmd.id.match(/^[a-zA-Z0-9_-]{1,80}$/))err('BAD_KEY','A valid event id is required.');const body=JSON.stringify([cmd.type,cmd.expectedRev,Object.entries(cmd.data??{}).sort(([a],[b])=>a.localeCompare(b))]);
  return this.db.tx(()=>{
   const prior=this.db.get('SELECT body,actor,rev FROM events WHERE tenant=? AND case_id=? AND key=?',ctx.tenant,ctx.id,cmd.id);
   if(prior){if(prior.body!==body||prior.actor!==ctx.role)err('KEY_CONFLICT','Event ID already belongs to a different action.',409);return {replay:true,acceptedRev:prior.rev}}
   const {state,note}=transition(this.state(ctx),ctx.role,cmd);this.db.run('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?)',ctx.tenant,ctx.id,state.rev,cmd.id,ctx.role,body,JSON.stringify(state),note,new Date().toISOString());return {replay:false,acceptedRev:state.rev}})}
 // Daily spend counters (UTC day). Returns false once name has reached max today.
 bump(name,max){const day=new Date().toISOString().slice(0,10);return this.db.tx(()=>{const n=this.db.get('SELECT n FROM usage WHERE day=? AND name=?',day,name)?.n??0;if(n>=max)return false;this.db.run('INSERT INTO usage VALUES(?,?,1) ON CONFLICT(day,name) DO UPDATE SET n=n+1',day,name);return true})}
}
