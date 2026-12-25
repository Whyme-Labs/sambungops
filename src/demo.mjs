// Scripted scenarios generate commands, not trusted outcomes.
import {profiles,serials} from './engine.mjs';
export const scenes=[
 ['customer','report','Report equipment fault'],['vendor','serial','Read back first serial'],['vendor','coverage','Check first warranty'],['vendor','serial','Correct the serial'],['vendor','coverage','Check corrected warranty'],['vendor','offer','Call Iman for inspection'],['technician:iman','decline','Iman declines'],['vendor','offer','Offer the visit to Mei'],['technician:mei','accept','Mei accepts 9 pm'],['technician:mei','part','Record unavailable part'],['vendor','quote','Issue RM180 repair quote'],['vendor','approve','Approve RM180'],['vendor','quote','Revise quote to RM240'],['vendor','callback','Read back the current commitments'],['vendor','approve','Approve the revised quote'],['technician:mei','part','Confirm part arrival'],['technician:mei','work','Record verified service observation'],['customer','confirm','Confirm service is restored']
];
export function sceneCommand(i,s){const [actor,type,label]=scenes[i]||[];if(!actor)return null;const ids=serials(s);const p=profiles[s.profile];let data={};
if(type==='serial')data={serial:i===1?ids.initial:ids.correct};
if(type==='offer')data={tech:i===5?'iman':'mei',slot:'tonight'};
if(['decline','accept'].includes(type))data={offerNo:s.offer?.no};
if(type==='part')data={available:i===15};
if(type==='quote')data={sen:i===10?18000:24000,scope:i===10?'Replace fan assembly':'Replace fan assembly and connector'};
if(type==='quote' && s.profile!=='cold')data.scope='Replace '+p.part+(i===10?'':' and connector');
if(type==='approve')data={quoteNo:s.quote?.no,sen:s.quote?.sen,scope:s.quote?.scope};
if(type==='work')data={evidence:s.profile==='cold'?'Technician observed stable 3°C for 30 minutes after repair.':'Technician recorded a successful commissioning check after replacement.'};
return {actor,cmd:{type,data,expectedRev:s.rev,id:'scene-'+i},label}}
