/**
 * Converts an explicitly calibrated, manually approved Vision sequence.
 * Vision must supply metric coordinates and stable anonymous role ids, never
 * infer a play or claim an action classification from unreviewed tracking.
 */
import {newId,normalizePlay} from './TacticsDocument.js';
export function fromReviewedVisionClip(clip) {
  if(clip?.reviewStatus!=='approved'||clip.coordinateSystem!=='fiba-metres-v1')
    throw new Error('Vision clip must be calibrated and reviewed');
  if(!Array.isArray(clip.frames)||!clip.frames.length)throw new Error('No reviewed frames');
  const frames=clip.frames.map((frame,i)=>({
    id:newId(),title:String(i+1),durationMs:frame.durationMs,
    entities:frame.entities.map(({roleId,type,label,x,y})=>({id:roleId,type,label,x,y})),marks:[]
  }));
  return normalizePlay({
    id:newId(),title:clip.title,type:clip.type??'scouting',court:clip.court,
    notes:'',source:{kind:'vision',clipId:clip.clipId,startMs:clip.startMs,endMs:clip.endMs},frames,
    edges:frames.slice(1).map((f,i)=>({id:newId(),from:frames[i].id,to:f.id,condition:'Continue'}))
  });
}
