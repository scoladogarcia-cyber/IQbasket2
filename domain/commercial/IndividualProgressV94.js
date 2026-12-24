/** Individual longitudinal metrics; never infer missing box-score fields or participation. */
import {benchmarkParticipation} from "../stats/BenchmarkEngine.js";
import {observed,inPeriod,valuation} from "./PackageDashboardMetrics.js";
const arr=v=>Array.isArray(v)?v:[];
const value=(r,...keys)=>observed(keys.map(k=>r[k]).find(v=>v!==null&&v!==undefined&&v!==""));
const total=values=>values.some(v=>v===null)?null:values.reduce((a,b)=>a+b,0);
const avg=values=>values.length?total(values)===null?null:total(values)/values.length:null;
export const PROGRESS_METRICS=["minutes","points","rebounds","assists","steals","blocks","blocksReceived","turnovers","pir","efficiency","training"];
export function progressSeasons(snapshot){
 const groups=new Map();
 for(const s of arr(snapshot?.seasons)){
  if(!s.season_id)continue;
  const existing=groups.get(s.season_id)||{id:s.season_id,name:s.season_name,start:s.season_start,teams:[],gameAccess:true,trainingAccess:true};
  if(!existing.teams.includes(s.team_name))existing.teams.push(s.team_name);
  existing.gameAccess=existing.gameAccess&&s.game_access===true;
  existing.trainingAccess=existing.trainingAccess&&s.training_access===true;
  groups.set(s.season_id,existing);
 }
 return [...groups.values()].sort((a,b)=>String(b.start||"").localeCompare(String(a.start||"")));
}
function gameMetrics(r){
 const off=value(r,"off_reb","rebounds_offensive"),def=value(r,"def_reb","rebounds_defensive");
 return {minutes:value(r,"minutes"),points:value(r,"points"),rebounds:off===null||def===null?null:off+def,assists:value(r,"assists"),steals:value(r,"steals"),blocks:value(r,"blocks_made","blocks"),blocksReceived:value(r,"blocks_received","blocksReceived"),turnovers:value(r,"turnovers"),pir:valuation(r,"pir"),efficiency:valuation(r,"efficiency")};
}
function unique(items,key){const seen=new Set();for(const item of items){if(!item[key]||seen.has(item[key]))throw Error("INDIVIDUAL_PROGRESS_DUPLICATE");seen.add(item[key]);}return items;}
export function individualProgress(snapshot,{seasonId="",teamSeasonId="",from="",to=""}={}){
 if(snapshot?.allowed!==true)throw Error("INDIVIDUAL_PROGRESS_DENIED");
 const seasons=progressSeasons(snapshot),contexts=arr(snapshot.seasons).filter(s=>!seasonId||s.season_id===seasonId);
 const selectedContexts=teamSeasonId?contexts.filter(s=>s.team_season_id===teamSeasonId):contexts;
 if(teamSeasonId&&!selectedContexts.length)throw Error("INDIVIDUAL_PROGRESS_TEAM_DENIED");
 const selected=progressSeasons({seasons:selectedContexts});
 if(seasonId&&!selected.length)throw Error("INDIVIDUAL_PROGRESS_SEASON_DENIED");
 const ids=new Set(selected.map(s=>s.id)),filter=r=>ids.has(r.season_id)&&(!teamSeasonId||r.team_season_id===teamSeasonId)&&inPeriod(r,from,to);
 const gameAccess=selected.length>0&&selected.every(s=>s.gameAccess),trainingAccess=selected.length>0&&selected.every(s=>s.trainingAccess);
 const gameRows=unique(arr(snapshot.games).filter(filter),"game_id").sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.game_id).localeCompare(String(b.game_id)));
 const active=gameRows.filter(benchmarkParticipation);
 const unknownParticipation=r=>value(r,"minutes")===null||value(r,"minutes")<=0;
 const trainingRows=unique(arr(snapshot.training).filter(filter),"training_session_id").sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.training_session_id).localeCompare(String(b.training_session_id)));
 const present=trainingRows.filter(r=>["PRESENT","PARTIAL"].includes(r.attendance_status));
 const known=trainingRows.filter(r=>["PRESENT","PARTIAL","ABSENT","EXCUSED"].includes(r.attendance_status));
 const rows=gameAccess?active.map(r=>({id:r.game_id,date:r.date,opponent:r.opponent??"",seasonId:r.season_id,teamSeasonId:r.team_season_id,...(unknownParticipation(r)?Object.fromEntries(PROGRESS_METRICS.filter(k=>k!=="training").map(k=>[k,null])):gameMetrics(r))})):[];
 const training=trainingAccess?present.map(r=>({id:r.training_session_id,date:r.date,seasonId:r.season_id,training:value(r,"minutes")})):[];
 const totals={},averages={};
 for(const key of PROGRESS_METRICS){const accessible=key==="training"?trainingAccess:gameAccess;const series=(key==="training"?training:rows).map(r=>r[key]);totals[key]=accessible?total(series):null;averages[key]=accessible?avg(series):null;}
 return {seasons,selected,rows,training,totals,averages,games:gameAccess&&!active.some(unknownParticipation)?active.length:null,sessions:trainingAccess?present.length:null,attendance:trainingAccess&&known.length?100*present.length/known.length:null};
}
export function progressSeries(result,key,cumulative=false){
 let running=0,complete=true;
 return (key==="training"?result.training:result.rows).map((r,i)=>{
  const v=observed(r[key]);if(v===null)complete=false;else running+=v;
  return {index:i+1,date:r.date,value:cumulative?(complete?running:null):v};
 });
}
