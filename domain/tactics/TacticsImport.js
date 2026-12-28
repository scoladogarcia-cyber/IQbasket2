import {normalizeWorkspace,parseWorkspace,serializeWorkspace} from './TacticsDocument.js';
import {fromReviewedVisionClip} from './VisionTacticsAdapter.js';
const sourceKey=p=>p.source?JSON.stringify([p.source.kind,p.source.clipId,p.source.startMs,p.source.endMs]):null;
/** Idempotent imports: identical IDs are reused, conflicting IDs never overwritten. */
export function mergeTacticsWorkspace(current,incoming){
 const next=normalizeWorkspace(current),src=normalizeWorkspace(incoming);
 for(const collection of ['plays','playbooks']){
  for(const item of src[collection]){
   const match=next[collection].find(p=>p.id===item.id);
   if(match){if(JSON.stringify(match)!==JSON.stringify(item))throw Error('TACTICS_IMPORT_CONFLICT');continue;}
   if(collection==='plays'&&sourceKey(item)&&next.plays.some(p=>sourceKey(p)===sourceKey(item)))throw Error('TACTICS_SOURCE_ALREADY_PRESENT');
   next[collection].push(item);
  }
 }
 return JSON.parse(serializeWorkspace(next));
}
export function importTacticsFile(text,current,{canReview=false}={}){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>4_000_000)throw Error('TACTICS_INVALID: file size');
 const raw=JSON.parse(text);
 if(raw.schema==='iqbasket.tactics.workspace')return {workspace:mergeTacticsWorkspace(current,parseWorkspace(text)),kind:'workspace'};
 if(raw.schema!=='iqbasket.vision.tactics-clip'||raw.version!==1||!canReview)throw Error('TACTICS_REVIEW_REQUIRED');
 const normalized=normalizeWorkspace(current);
 const clip=raw.clip,key=JSON.stringify(['vision',clip?.clipId,clip?.startMs,clip?.endMs]);
 if(normalized.plays.some(p=>sourceKey(p)===key))return {workspace:normalized,kind:'duplicate'};
 const play=fromReviewedVisionClip(clip);
 return {workspace:mergeTacticsWorkspace(normalized,{schema:normalized.schema,version:normalized.version,plays:[play],playbooks:[]}),kind:'vision'};
}
