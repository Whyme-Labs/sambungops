import {profiles,callbackLines,phase} from './engine.mjs';
export function project(s,role,events){
  const common={profile:s.profile,site:profiles[s.profile].site,asset:profiles[s.profile].asset,rev:s.rev,status:phase(s),serial:s.serial,role};
  if(role==='vendor')return {...common,state:s,events};
  if(role==='customer')return {...common,lines:callbackLines(s),lastCallback:s.callback,canConfirm:!!s.proof&&!s.closed,closed:s.closed,reported:s.reported};
  // A technician sees their own visit: the confirmed one, or an open request (an earlier-visit request included).
  const mine=[s.alt,s.offer].find(x=>x?.tech===role.split(':')[1] && ['pending','accepted'].includes(x.status));
  return mine?{...common,offer:mine,part:s.part,canWork:!!(s.part?.available&&s.approval&&!s.closed),closed:s.closed}: {role,rev:s.rev,assigned:false,status:'No assigned visit'};
}
