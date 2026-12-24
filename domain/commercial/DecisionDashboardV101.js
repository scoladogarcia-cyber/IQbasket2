/** Read-only decision support over already scoped dashboard projections.
 * These are descriptive observations, never causal claims, predictions or grades.
 * Missing data are not zeros and different team/season contexts are not pooled for trends.
 */
import { observed } from './PackageDashboardMetrics.js';
import { classifyShotCourtZone } from '../analytics/ShotCourtGeometry.js';

const list = value => Array.isArray(value) ? value : [];
const dateValid = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value ?? ''));
const mean = values => values.reduce((a,b)=>a+b,0)/values.length;
const nonnegative = value => { const n=observed(value); return n!==null&&n>=0?n:null; };
const ordered = rows => list(rows).filter(r=>dateValid(r?.date)).slice().sort((a,b)=>a.date.localeCompare(b.date));
export const DECISION_WINDOW=3;

/** Compare the latest two equally sized chronological windows, without skipping gaps. */
export function compareWindows(rows, key, {signed=false}={}) {
  const recent=list(rows).slice(-2*DECISION_WINDOW);
  if(recent.length!==2*DECISION_WINDOW||recent.some((r,i)=>!dateValid(r?.date)||r.unclosed||(i&&r.date<recent[i-1].date)))return null;
  const values=recent.map(r=>signed?observed(r[key]):nonnegative(r[key]));
  if(values.some(v=>v===null))return null;
  const before=mean(values.slice(0,DECISION_WINDOW)),after=mean(values.slice(DECISION_WINDOW));
  return {before,after,change:after-before,first:recent[0].date,last:recent.at(-1).date,n:DECISION_WINDOW};
}

/** Only recorded final results; partial and open actas are explicit in coverage. */
export function teamDecisionModel(data) {
  const raw=list(data?.results), closed=raw.filter(r=>!r.unclosed&&nonnegative(r.value)!==null&&nonnegative(r.other)!==null);
  const dated=ordered(closed).map(r=>({date:r.date,label:r.label??'',value:nonnegative(r.value),other:nonnegative(r.other),margin:nonnegative(r.value)-nonnegative(r.other)}));
  const wins=closed.filter(r=>Number(r.value)>Number(r.other)).length;
  const losses=closed.filter(r=>Number(r.value)<Number(r.other)).length;
  const recorded=nonnegative(data?.games);
  const excluded=recorded===null?null:Math.max(0,recorded-closed.length);
  // Do not skip incomplete or open records to produce a favorable trend.
  const canCompare=recorded!==null&&excluded===0&&dated.length===closed.length;
  return {kind:'team',games:closed.length,recorded,wins,losses,ties:closed.length-wins-losses,excluded,
    winRate:closed.length?100*wins/closed.length:null,
    scoring:closed.length?mean(closed.map(r=>Number(r.value))):null,
    conceding:closed.length?mean(closed.map(r=>Number(r.other))):null,
    series:dated,trend:canCompare?['value','other','margin'].flatMap(key=>{const c=compareWindows(dated,key,{signed:key==='margin'});return c?[{key,...c}]:[]}):[]};
}

/** Per-game raw historical metrics from the authorized individual projection. */
export function individualDecisionModel(result,{field='pir',contextCount}={}) {
  const metrics=['minutes','points','rebounds','assists',field==='efficiency'?'efficiency':'pir'];
  const rows=list(result?.rows);
  // Roster/training-only contexts are not match evidence. Use the actual
  // authorized team-season IDs on participating records, not team names.
  const realContexts=new Set(rows.map(r=>r.teamSeasonId).filter(Boolean));
  const hasContextIds=rows.length>0&&rows.every(r=>r.teamSeasonId&&r.seasonId);
  const single=hasContextIds
    ? realContexts.size===1&&new Set(rows.map(r=>r.seasonId)).size===1
    : result?.selected?.length===1&&result.selected[0]?.teams?.length===1&&(contextCount===undefined||contextCount===1);
  const valid=ordered(rows);
  const trend=single&&valid.length===rows.length&&observed(result.games)!==null?metrics.flatMap(key=>{
    const c=compareWindows(valid,key,{signed:key==='pir'||key==='efficiency'});return c?[{key,...c}]:[];
  }):[];
  return {kind:'individual',games:observed(result?.games),metrics:metrics.map(key=>({key,value:observed(result?.averages?.[key]),
    known:rows.filter(r=>observed(r?.[key])!==null).length,n:rows.length,series:valid.map(r=>({date:r.date,value:observed(r[key])}))})),trend};
}

/** Training/competition fallback: show only available approved projections. */
export function activityDecisionModel(id,data) {
  const family=id==='FAMILIES';
  const source=family?data?.career:data;
  const rows=ordered(family?data?.recent:data?.results).map(r=>({date:r.date,label:r.label??'',value:observed(r.value)}));
  const attendance=nonnegative(source?.attendance);
  return {kind:id==='COACHES'?'coach':family?'family':'player',series:rows,
    attendance:attendance!==null&&attendance<=100?attendance:null,
    pending:id==='COACHES'?nonnegative(data?.pending):null,
    objectives:data?.objectives&&nonnegative(data.objectives.total)>0&&nonnegative(data.objectives.completed)!==null&&data.objectives.completed<=data.objectives.total?{completed:nonnegative(data.objectives.completed),total:nonnegative(data.objectives.total)}:null,
    focus:id==='COACHES'?Object.entries(data?.focuses??{}).map(([key,value])=>({key,value:nonnegative(value)})).filter(r=>r.value!==null):[],
    sessions:id==='COACHES'?nonnegative(data?.sessions):null,partial:data?.partial===true};
}

export const SHOT_ZONES=['paint','mid','leftCorner','rightCorner','arc'];
/** Spatial distribution of the canonical own shot map; never extrapolate to missing shots. */
export function shotZoneDecisionModel(shots) {
  const zones=Object.fromEntries(SHOT_ZONES.map(key=>[key,{key,attempts:0,made:0,points:0,knownPoints:true}]));
  for(const s of list(shots?.shots)){
    const x=nonnegative(s?.x),y=nonnegative(s?.y);
    if(x===null||y===null||x>100||y>100||typeof s.made!=='boolean')continue;
    const z=zones[classifyShotCourtZone({coord_x:x,coord_y:y})];
    if(z){z.attempts++;if(s.made){z.made++;const points=observed(s.points);if(points===2||points===3)z.points+=points;else z.knownPoints=false;}}
  }
  return {located:Object.values(zones).reduce((a,b)=>a+b.attempts,0),observed:nonnegative(shots?.observed),zones:Object.values(zones).map(z=>({...z,rate:z.attempts?100*z.made/z.attempts:null,pointsPerShot:z.attempts&&z.knownPoints?z.points/z.attempts:null}))};
}
