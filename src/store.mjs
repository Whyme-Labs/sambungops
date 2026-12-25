import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fresh,transition,Refusal,roles,callbackLines,phase,profiles,staff,slots} from './engine.mjs';
function err(code,msg,status=400){throw new Refusal(code,msg,status)}
import {project} from './project.mjs';
export class Store{
 constructor(file=':memory:'){this.db=new DatabaseSync(file);this.db.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));this.db.exec('PRAGMA busy_timeout=3000');}
 create(profile='cold',tenant='demo-vendor'){fresh(profile);const id=randomBytes(6).toString('hex');const links={};this.db.exec('BEGIN');try{this.db.prepare('INSERT INTO cases VALUES(?,?,?)').run(tenant,id,profile);for(const role of roles){const token=randomBytes(24).toString('hex');this.db.prepare('INSERT INTO capabilities VALUES(?,?,?,?)').run(token,tenant,id,role);links[role]=token}this.db.exec('COMMIT');return {id,links}}catch(e){this.db.exec('ROLLBACK');throw e}}
 auth(token){return this.db.prepare('SELECT case_id AS id,tenant,role FROM capabilities WHERE token=?').get(token??'')||err('UNAUTHORIZED','Invalid demo access link.',403)}
 state({tenant,id}){const c=this.db.prepare('SELECT profile FROM cases WHERE tenant=? AND id=?').get(tenant,id);if(!c)err('NOT_FOUND','Unknown case.',404);const row=this.db.prepare('SELECT state FROM events WHERE tenant=? AND case_id=? ORDER BY rev DESC LIMIT 1').get(tenant,id);return row?JSON.parse(row.state):fresh(c.profile)}
 view(ctx){const s=this.state(ctx);const events=ctx.role==='vendor'?this.db.prepare('SELECT rev,key as correlation,actor,note,at FROM events WHERE tenant=? AND case_id=? ORDER BY rev ASC').all(ctx.tenant,ctx.id):undefined;return project(s,ctx.role,events)}
 apply(ctx,cmd){if(!cmd||typeof cmd.id!=='string'||!cmd.id.match(/^[a-zA-Z0-9_-]{1,80}$/))err('BAD_KEY','A valid event id is required.');const body=JSON.stringify([cmd.type,cmd.expectedRev,Object.entries(cmd.data??{}).sort(([a],[b])=>a.localeCompare(b))]);
 this.db.exec('BEGIN IMMEDIATE');try{
 const prior=this.db.prepare('SELECT body,actor,rev FROM events WHERE tenant=? AND case_id=? AND key=?').get(ctx.tenant,ctx.id,cmd.id);
 if(prior){if(prior.body!==body||prior.actor!==ctx.role)err('KEY_CONFLICT','Event ID already belongs to a different action.',409);this.db.exec('COMMIT');return {replay:true,acceptedRev:prior.rev}}
 const {state,note}=transition(this.state(ctx),ctx.role,cmd);this.db.prepare('INSERT INTO events VALUES(?,?,?,?,?,?,?,?,?)').run(ctx.tenant,ctx.id,state.rev,cmd.id,ctx.role,body,JSON.stringify(state),note,new Date().toISOString());this.db.exec('COMMIT');return {replay:false,acceptedRev:state.rev};
 }catch(e){this.db.exec('ROLLBACK');throw e}}
}
