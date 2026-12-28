/** Descriptive geometry only. Reviewed Vision positions are observations;
 * diagram positions are intended. No classifier, causal judgement or sport rating. */
import {normalizePlay} from './TacticsDocument.js';
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const round=x=>Math.round(x*100)/100;
function span(points,key){return points.length>=2?round(Math.max(...points.map(p=>p[key]))-Math.min(...points.map(p=>p[key]))):null;}
export function describeTacticalFrame(play,frameId){
 const p=normalizePlay(play),f=p.frames.find(x=>x.id===frameId);if(!f)throw Error('TACTICS_UNKNOWN_FRAME');
 const attack=f.entities.filter(e=>e.type==='attacker'),defense=f.entities.filter(e=>e.type==='defender');
 const nearest=attack.map(a=>({label:a.label||a.id,metres:defense.length?round(Math.min(...defense.map(d=>dist(a,d)))):null}));
 return {kind:p.source?'reviewed-trace':'diagram',attackers:attack.length,defenders:defense.length,
  attackingWidthM:span(attack,'x'),attackingDepthM:span(attack,'y'),nearestDefenderM:nearest,branches:p.edges.filter(e=>e.from===frameId).length};
}
