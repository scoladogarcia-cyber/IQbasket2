/** Read-only benchmark adapter. The browser never elevates database access:
 * all game/stat reads use the user's RLS-bound session and an exact team-season.
 * Team benchmarks additionally require the existing server-verified entitlement.
 */
import { Permission } from "../../security/permissions.js";
import { EntitlementService } from "../security/EntitlementService.js";
import { EntitlementCode } from "../../security/entitlements.js";
import { BENCHMARK_METRICS, benchmarkParticipation, buildTeamBenchmark, buildSelfBenchmark, buildBenchmarkTrend, estimateNetworkPercentile, networkReliability } from "../../domain/stats/BenchmarkEngine.js";
import { isFinishedGame, dateOf, inPeriod } from "../../domain/commercial/PackageDashboardMetrics.js";

const id=v=>String(v??"");
const same=(a,b)=>Boolean(a&&b&&id(a)===id(b));
const pos=p=>String(p?.primary_position??p?.primaryPosition??p?.position??"").trim().toUpperCase();
const allowed=(auth,p,c)=>auth?.can?.(p,c)===true&&auth?.canPreview?.(p,c)===true;
const ownRoles=new Set(["JUGADOR","FAMILIA_TUTOR"]);
const deadline=async promise=>{
  let timer;
  try{return await Promise.race([Promise.resolve(promise),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("BENCHMARK_TIMEOUT")),8000);})]);}
  finally{clearTimeout(timer);}
};
async function pages(factory){
  const limit=200,result=[];
  for(let offset=0;offset<20000;offset+=limit){
    const {data,error}=await deadline(factory().range(offset,offset+limit-1));
    if(error||!Array.isArray(data))throw Error("BENCHMARK_READ_FAILED");
    result.push(...data);
    if(data.length<limit)return result;
  }
  throw Error("BENCHMARK_SCOPE_TOO_LARGE");
}
function ageOn(date,birth){
  if(!date||!birth)return null;
  const d=new Date(date+"T12:00:00Z"),b=new Date(String(birth).slice(0,10)+"T12:00:00Z");
  if(Number.isNaN(d.getTime())||Number.isNaN(b.getTime()))return null;
  let a=d.getUTCFullYear()-b.getUTCFullYear();
  if(d.getUTCMonth()<b.getUTCMonth()||(d.getUTCMonth()===b.getUTCMonth()&&d.getUTCDate()<b.getUTCDate()))a--;
  return a>=0?a:null;
}
export function cohortKey(player,team,games){
  const dates=games.map(dateOf).filter(Boolean).sort(),mid=dates[Math.floor(dates.length/2)];
  const age=ageOn(mid,player?.birth_date??player?.birthDate);
  const norm=v=>String(v||"ALL").trim().toUpperCase().replace(/\s+/g,"_");
  return `CATEGORY:${norm(team?.category)}|COMP:${norm(team?.competition)}|POS:${norm(pos(player))}|AGE:${age??"NA"}`;
}
const contextRole=(auth,scope)=>[auth?.getAuthenticatedRole?.(),auth?.getEffectiveRole?.(scope)];
export function canViewTeamBenchmark(auth,scope){
  return !!scope?.teamId&&!!scope?.teamSeasonId&&!!scope?.playerId&&
    !contextRole(auth,scope).some(r=>ownRoles.has(r))&&
    allowed(auth,Permission.VIEW_BENCHMARKS,scope)&&allowed(auth,Permission.VIEW_PLAYER_STATS,scope);
}
function playedRows(rows){
  // DNP is not participation; missing minutes are deliberately retained.
  return rows.filter(benchmarkParticipation);
}
export function projectBenchmark(snapshot,{from="",to="",positionOnly=false}={}){
  if(from&&to&&from>to)throw Error("BENCHMARK_INVALID_PERIOD");
  const {player,players,games,rows,network=[]}=snapshot;
  const selected=games.filter(g=>inPeriod(g,from,to));
  const dates=new Map(selected.map(g=>[id(g.id),dateOf(g)]));
  const cohort=players.filter(p=>!positionOnly||same(p.id,player.id)||(pos(player)&&pos(p)===pos(player)));
  const map=new Map(cohort.map(p=>[id(p.id),[]]));
  for(const r of rows)if(dates.has(id(r.game_id))&&map.has(id(r.player_id)))map.get(id(r.player_id)).push(r);
  const own=playedRows(map.get(id(player.id))||[]).sort((a,b)=>dates.get(id(a.game_id)).localeCompare(dates.get(id(b.game_id)))||id(a.game_id).localeCompare(id(b.game_id)));
  const split=Math.floor(own.length/2);
  const teamBenchmark=buildTeamBenchmark({targetPlayerId:player.id,statsByPlayer:map});
  const metrics=new Map(teamBenchmark.metrics.map(m=>[m.code,m]));
  return {gamesCount:selected.length,teamBenchmark,selfBenchmark:buildSelfBenchmark({earlyStats:own.slice(0,split),recentStats:own.slice(split)}),
    trend:buildBenchmarkTrend({targetPlayerId:player.id,statsByPlayer:map,dates}),
    network:from||to?[]:network.filter(s=>networkReliability(s.sample_size)!=="HIDDEN"&&metrics.has(s.metric_code)).map(s=>{
      const metric=metrics.get(s.metric_code);
      return {...s,percentile:estimateNetworkPercentile(s,metric.targetRaw??null,metric.higher),value:metric.value};
    })};
}

export class BenchmarkService {
  constructor(client,auth){this.client=client?.supabase||client?.default||client;this.auth=auth;}
  async _licensed(scope){
    if(this.auth.getAuthenticatedRole?.()==="SUPERADMIN"&&this.auth.getEffectiveRole?.(scope)==="SUPERADMIN"){
      try{const {data,error}=await deadline(this.client.rpc("iq_v3_is_global_superadmin"));if(!error&&data===true)return true;}catch{}
    }
    try{return (await deadline(new EntitlementService(this.client).check({subjectType:"TEAM",subjectId:scope.teamId,teamSeasonId:scope.teamSeasonId,entitlementCode:EntitlementCode.BENCHMARKING}))).allowed===true;}
    catch{return false;}
  }
  async load({teamId,teamSeasonId,playerId,players=[],team={}}={}){
    const scope={teamId,teamSeasonId,playerId,playerTeamId:teamId};
    if(!canViewTeamBenchmark(this.auth,scope)||!players.some(p=>same(p.id,playerId)))throw Error("BENCHMARK_DENIED");
    if(!await this._licensed(scope))throw Error("BENCHMARK_LICENSE");
    const authorized=players.filter(p=>p.id&&allowed(this.auth,Permission.VIEW_PLAYER_STATS,{...scope,playerId:p.id}));
    const player=authorized.find(p=>same(p.id,playerId));
    if(!player)throw Error("BENCHMARK_DENIED");
    const ids=new Set(authorized.map(p=>id(p.id)));
    const games=(await pages(()=>this.client.from("games").select("id,team_id,team_season_id,date,game_date,status,play_state,opponent")
      .eq("team_id",teamId).eq("team_season_id",teamSeasonId).order("id")))
      .filter(g=>same(g.team_id,teamId)&&same(g.team_season_id,teamSeasonId)&&isFinishedGame(g)&&/^\d{4}-\d{2}-\d{2}$/.test(dateOf(g)));
    const rows=[];
    const fields="id,game_id,player_id,minutes,points,off_reb,def_reb,rebounds_offensive,rebounds_defensive,assists,steals,blocks_made,blocks,turnovers,fg2_made,fg2_attempted,fg3_made,fg3_attempted,ft_made,ft_attempted,fouls_committed,fouls_drawn,fouls_received,blocks_received";
    const playerIds=[...ids];
    for(let i=0;i<games.length;i+=100){
      const gameIds=games.slice(i,i+100).map(g=>g.id),valid=new Set(gameIds.map(id));
      for(let j=0;j<playerIds.length;j+=100){
        const batch=playerIds.slice(j,j+100),batchIds=new Set(batch);
        rows.push(...(await pages(()=>this.client.from("player_game_stats").select(fields).in("game_id",gameIds).in("player_id",batch).order("id"))).filter(r=>valid.has(id(r.game_id))&&batchIds.has(id(r.player_id))));
      }
    }
    // Existing RPC only exposes aggregate snapshots; never fabricate peer dots.
    let network=[];
    if(games.length){
      try{
        const {data,error}=await deadline(this.client.rpc("iq_v58_network_benchmark_snapshot",{p_team_season_id:teamSeasonId,p_cohort_key:cohortKey(player,team,games),p_metric_codes:BENCHMARK_METRICS.map(m=>m.code)}));
        if(!error&&Array.isArray(data))network=data.filter(s=>s.reliability!=="HIDDEN"&&networkReliability(s.sample_size)!=="HIDDEN");
      }catch{/* Local comparison remains useful if no network snapshot is available. */}
    }
    return {player,players:authorized,games,rows,network,cohortKey:cohortKey(player,team,games)};
  }
  async getPlayerBenchmark(context){return projectBenchmark(await this.load(context));}
}
export default BenchmarkService;
