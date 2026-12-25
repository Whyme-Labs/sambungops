import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeTurn} from '../src/voice.mjs';
import {Store} from '../src/store.mjs';
import {sceneCommand} from '../src/demo.mjs';
test('final transcript to explicit tech commitment: ambiguous, partial and stale do not commit',()=>{
 const db=new Store(),{links}=db.create();const vendor=db.auth(links.vendor);
 for(let i=0;i<=5;i++){const {actor,cmd}=sceneCommand(i,db.state(vendor));db.apply(db.auth(links[actor]),cmd)}
 const ctx=db.auth(links['technician:iman']);const base={role:ctx.role,view:db.view(ctx),turnId:'SIM-1'};
 for(const text of ['yes','Maybe I accept inspection offer 1','I accept inspection offer 1 if I get the part'])assert.equal(proposeTurn({...base,utterance:text}).kind,'clarify');
 assert.equal(proposeTurn({...base,utterance:'I accept inspection offer 1',final:false}).kind,'wait');
 assert.equal(db.state(vendor).offer.status,'pending');
 const p=proposeTurn({...base,utterance:'I accept inspection offer 1.'});assert.equal(p.kind,'proposal');db.apply(ctx,p.cmd);assert.equal(db.state(vendor).offer.status,'accepted');assert.equal(db.apply(ctx,p.cmd).replay,true);
});
test('old offer and guessed serial rejected by domain after parser',()=>{const db=new Store(),{links}=db.create();const vendor=db.auth(links.vendor);
 for(let i=0;i<=7;i++){const {actor,cmd}=sceneCommand(i,db.state(vendor));db.apply(db.auth(links[actor]),cmd)}
 const ctx=db.auth(links['technician:mei']);const p=proposeTurn({role:ctx.role,view:db.view(ctx),turnId:'SIM-old',utterance:'I accept inspection offer 1.'});assert.throws(()=>db.apply(ctx,p.cmd),/replaced/);
 const q=proposeTurn({role:'vendor',view:db.view(vendor),turnId:'SIM-wrong',utterance:'Correct serial COLD-9999.'});assert.throws(()=>db.apply(vendor,q.cmd),/not in the vendor/);
});
