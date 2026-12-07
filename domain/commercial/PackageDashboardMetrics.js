/** Read-only dashboard projections. No persistence, identity inference or synthetic scores. */
import { confirmedTrainingModality } from "../player360/TrainingModality.js";
import { TRAINING_DEVELOPMENT_TYPES } from "../../config/training-development.config.js";
import { trainingAreasV93 } from "../player360/UnifiedTrainingV93.js";
import { buildGameShotMaps } from "../analytics/GameReportShotMaps.js";
import { StatsEngine } from "../../engine/StatsEngine.js";
import { BoxScoreCalculator } from "../stats/BoxScoreCalculator.js";
import { selectScopedPlayerStatsV81 } from "../stats/StatScopeV81.js";
export const observed = v => v !== null && v !== undefined && v !== "" && typeof v !== "boolean" && Number.isFinite(Number(v)) ? Number(v) : null;
const get = (r,keys) => observed(keys.map(k=>r[k]).find(v=>v!==null&&v!==undefined&&v!==""));
const rows = v=>Array.isArray(v)?v:[];
export const dateOf = r=>String(r.date??r.game_date??r.session_date??"").slice(0,10);
export const inPeriod = (r,from="",to="")=> (!from&&!to)||(/^\d{4}-\d{2}-\d{2}$/.test(dateOf(r))&&(!from||dateOf(r)>=from)&&(!to||dateOf(r)<=to));
export const average = values=>values.length&&values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0)/values.length:null;
export const sum = values=>values.length&&values.every(v=>v!==null)?values.reduce((a,b)=>a+b,0):null;
export const scoreFor = g=>get(g,["team_score","teamScore","our_score"]);
export const scoreAgainst = g=>get(g,["opponent_score","opponentScore","opp_score"]);
export const isFinishedGame = g=>g.play_state!=null&&g.play_state!==""?String(g.play_state).toUpperCase()==="FINISHED":["COMPLETED","FINISHED","CLOSED","FINALIZADO","FINAL"].includes(String(g.status||"").toUpperCase());
const final=isFinishedGame;
export function scopedGames(games,scope,from,to){
 return rows(games).filter(g=>String(g.team_id??g.teamId??"")===String(scope.teamId)&&
 (g.team_season_id??g.teamSeasonId ? String(g.team_season_id??g.teamSeasonId)===String(scope.teamSeasonId) : !!scope.legacySeasonId&&String(g.season_id??g.seasonId??"")===String(scope.legacySeasonId))&&inPeriod(g,from,to));
}
const shotKeys=[["fg2_made","fg2Made","points_2_made"],["fg2_attempted","fg2Attempted","points_2_attempted"],["fg3_made","fg3Made","points_3_made"],["fg3_attempted","fg3Attempted","points_3_attempted"],["ft_made","ftMade","free_throws_made"],["ft_attempted","ftAttempted","free_throws_attempted"]];
const commonKeys=[...shotKeys,["off_reb","offReb","rebounds_offensive"],["def_reb","defReb","rebounds_defensive"],["assists","ast"],["steals","stl"],["blocks_made","blocksMade","blocks","blk"],["turnovers","tov"]];
const pirKeys=[...commonKeys,["fouls_committed","foulsCommitted","fouls","pf"],["fouls_drawn","foulsDrawn","fouls_received","fd"],["blocks_received","blocksReceived","ba"]];
export function valuation(row,field){
 const keys=field==="pir"?pirKeys:commonKeys;
 if(!keys.every(k=>get(row,k)!==null))return null;
 if([0,2,4].some(i=>get(row,shotKeys[i])>get(row,shotKeys[i+1])))return null;
 return observed(BoxScoreCalculator.calculatePlayerBoxScore(row)[field==="pir"?"pir":"efficiency"]);
}
export function teamProjection(games,stats){
 // The scoreboard shares General\u2019s recorded-result policy; unfinished records are explicitly flagged.
 const completed=StatsEngine.filterPlayedGames(rows(games));
 const scored=completed.filter(g=>scoreFor(g)!==null&&scoreAgainst(g)!==null);
 const playerRows=selectScopedPlayerStatsV81(rows(stats),scored);
 const coverage=scored.length>0&&scored.every(g=>{
  if(g.capture_detail==="RESULT_ONLY")return false;
  if(!final(g))return false;
  const relevant=playerRows.filter(r=>String(r.game_id??r.gameId)===String(g.id));
  // A partial acta must not yield a supposedly complete team rating.
  return relevant.length>0&&relevant.every(r=>commonKeys.every(k=>get(r,k)!==null))&&
   sum(relevant.map(r=>get(r,["points"])))===scoreFor(g);
 });
 const k=StatsEngine.calculateTeamDashboardKPIs(scored,coverage?playerRows:[]);
 const completeScores=scored.length===completed.length;
 const ordered=[...scored].sort((a,b)=>dateOf(a).localeCompare(dateOf(b)));
 return {games:completed.length,unclosed:completed.filter(g=>!final(g)).length,wins:completeScores?k.wins:null,losses:completeScores?k.losses:null,
 points:completeScores&&scored.length?k.ppg:null,against:completeScores&&scored.length?k.oppPpg:null,
 ortg:coverage?k.ortg:null,net:null,efg:coverage?k.efg:null,
 results:ordered.map(g=>({date:dateOf(g),label:g.opponent_name??g.opponentName??g.opponent??"",value:scoreFor(g),other:scoreAgainst(g),unclosed:!final(g)}))};
}
export function playerProjection(games,stats,playerId,field){
 const played=rows(games).filter(final);
 const selected=selectScopedPlayerStatsV81(rows(stats),played).filter(r=>String(r.player_id??r.playerId)===String(playerId));
 const active=selected.filter(r=>get(r,["minutes","minutesPlayed"])>0);
 const map=new Map(played.map(g=>[String(g.id),g]));
 const values=active.map(r=>valuation(r,field));
 return {games:selected.some(r=>get(r,["minutes","minutesPlayed"])===null)?null:active.length,
 minutes:sum(active.map(r=>get(r,["minutes","minutesPlayed"]))),value:average(values),
 points:average(active.map(r=>get(r,["points"]))),
 results:active.map((r,i)=>({date:dateOf(map.get(String(r.game_id??r.gameId))),value:values[i]})).sort((a,b)=>a.date.localeCompare(b.date))};
}
/** Active cycle only; no inferred progress or missing permissions converted to zero. */
export function objectiveProjection(snapshot){
 if(snapshot?.allowed!==true)return null;
 const cycle=snapshot.current_cycle;
 if(!cycle||!Array.isArray(cycle.actions))return {completed:0,total:0,actions:[]};
 const actions=cycle.actions.filter(a=>["PLANNED","IN_PROGRESS","COMPLETED","SKIPPED"].includes(a.status));
 return {completed:actions.filter(a=>a.status==="COMPLETED").length,total:actions.filter(a=>a.status!=="SKIPPED").length,
 actions:actions.filter(a=>a.status!=="SKIPPED").map(a=>({title:String(a.title??""),status:a.status}))};
}
export function trainingProjection(sessions,today,playerId=""){
 const relevant=rows(sessions).filter(s=>!["ARCHIVED","CANCELLED"].includes(s.status));
 const completed=relevant.filter(s=>s.status==="COMPLETED"&&dateOf(s)<=today);
 const participants=completed.flatMap(s=>rows(s.participants)).filter(p=>!playerId||String(p.player_id)===String(playerId));
 const known=participants.filter(p=>["PRESENT","PARTIAL","ABSENT","EXCUSED"].includes(p.attendance_status));
 const present=known.filter(p=>["PRESENT","PARTIAL"].includes(p.attendance_status));
 const included=s=>!playerId||rows(s.participants).some(p=>String(p.player_id)===String(playerId));
 const participated=s=>!playerId||rows(s.participants).some(p=>String(p.player_id)===String(playerId)&&["PRESENT","PARTIAL"].includes(p.attendance_status));
 const performed=completed.filter(participated);
 const modality={TEAM:0,TECHNIFICATION:0,UNKNOWN:0};
 const focuses=Object.fromEntries(TRAINING_DEVELOPMENT_TYPES.map(k=>[k,0]));
 let unclassifiedFocus=0;
 for(const session of performed){
  modality[confirmedTrainingModality(session)||"UNKNOWN"]++;
  const codes=new Set(trainingAreasV93(session));
  if(!codes.size)unclassifiedFocus++;
  for(const code of codes)focuses[code]++;
 }
 return {modality,focuses,unclassifiedFocus,sessions:performed.length,pending:relevant.filter(s=>s.status==="PLANNED"&&dateOf(s)<=today&&included(s)).length,
 minutes:playerId?sum(present.map(p=>observed(p.participated_minutes))):sum(completed.map(s=>observed(s.duration_minutes))),
 attendance:known.length?100*present.length/known.length:null,
 results:completed.filter(participated).map(s=>({date:dateOf(s),label:s.title,value:playerId?sum(rows(s.participants).filter(p=>String(p.player_id)===String(playerId)&&["PRESENT","PARTIAL"].includes(p.attendance_status)).map(p=>observed(p.participated_minutes))):observed(s.duration_minutes)})).sort((a,b)=>a.date.localeCompare(b.date)),
 upcoming:relevant.filter(s=>s.status==="PLANNED"&&dateOf(s)>today&&included(s)).sort((a,b)=>dateOf(a).localeCompare(dateOf(b)))};
}

/** No synthetic lineups: only observed five-player combinations with recorded time. */
export function lineupProjection(items,players){
 const names=new Map(rows(players).map(p=>[String(p.id),p.name||[p.first_name??p.firstName,p.last_name??p.lastName].filter(Boolean).join(" ")]));
 const grouped=new Map();
 for(const row of rows(items)){
  const ids=Array.isArray(row.player_ids)?row.player_ids.map(String).sort():[];
  const seconds=observed(row.seconds_played),forPoints=observed(row.points_for),against=observed(row.points_against);
  if(ids.length!==5||new Set(ids).size!==5||!ids.every(id=>names.has(id))||seconds===null||seconds<=0)continue;
  const key=JSON.stringify(ids),v=grouped.get(key)||{names:ids.map(id=>names.get(id)),seconds:0,forPoints:0,against:0,complete:true,games:new Set()};
  v.seconds+=seconds;v.games.add(String(row.game_id));
  if(forPoints===null||against===null)v.complete=false;else{v.forPoints+=forPoints;v.against+=against;}
  grouped.set(key,v);
 }
 return [...grouped.values()].map(v=>({names:v.names,minutes:v.seconds/60,games:v.games.size,differential:v.complete?v.forPoints-v.against:null})).sort((a,b)=>b.minutes-a.minutes);
}
export function shotProjection(events,games,playerId=null){
 const ids=new Set(rows(games).filter(final).map(g=>String(g.id)));
 const selected=rows(events).filter(e=>ids.has(String(e.game_id??e.gameId))&&(!playerId||String(e.player_id??e.playerId)===String(playerId)));
 return buildGameShotMaps(selected).our;
}
