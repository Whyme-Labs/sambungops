// Node adapter: the Ledger over a node:sqlite file (or :memory:).
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {Ledger} from './ledger.mjs';
export class Store extends Ledger{
 constructor(file=':memory:'){const d=new DatabaseSync(file);d.exec(readFileSync(new URL('../schema.sql',import.meta.url),'utf8'));d.exec('PRAGMA busy_timeout=3000');
  super({get:(q,...a)=>d.prepare(q).get(...a),all:(q,...a)=>d.prepare(q).all(...a),run:(q,...a)=>d.prepare(q).run(...a),close:()=>d.close(),
   tx:f=>{d.exec('BEGIN IMMEDIATE');try{const r=f();d.exec('COMMIT');return r}catch(e){d.exec('ROLLBACK');throw e}}})}
}
