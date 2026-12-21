import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { aggregatePlayerStats,buildTeamBenchmark,buildBenchmarkTrend,buildSelfBenchmark,estimateNetworkPercentile } from "../domain/stats/BenchmarkEngine.js";
import { BenchmarkService,canViewTeamBenchmark,projectBenchmark } from "../services/player360/BenchmarkService.js";
import { renderTeamIntelligence,renderDistribution } from "../views/player360/PlayerIntelligenceRenderer.js";
import { PLAYER_INTELLIGENCE_LOCALES } from "../locales/playerIntelligence.js";
import { Permission } from "../security/permissions.js";

const players=Array.from({length:6},(_,i)=>({id:"p"+i,primary_position:i<5?"SG":"C"}));
const games=Array.from({length:6},(_,i)=>({id:"g"+i,team_id:"t",team_season_id:"s",play_state:"FINISHED",date:`2026-${i<3?"10":"11"}-0${i+1}`}));
const stat=(p,g,i)=>({id:p+g,player_id:p,game_id:g,minutes:20,points:i*2,off_reb:1,def_reb:2,assists:i,steals:1,blocks_made:0,turnovers:i,fg2_made:i,fg2_attempted:10,fg3_made:0,fg3_attempted:1,ft_made:0,ft_attempted:0,fouls_committed:1,fouls_drawn:1,blocks_received:0});
const rows=players.flatMap((p,i)=>games.map(g=>stat(p.id,g.id,i+1)));
const snapshot={players,player:players[2],games,rows,network:[]};
const m=(d,code)=>d.teamBenchmark.metrics.find(m=>m.code===code);
const all=projectBenchmark(snapshot),samePosition=projectBenchmark(snapshot,{positionOnly:true});
assert.equal(m(all,"PTS_PER40").percentile,40);
assert.equal(m(all,"PTS_PER40").value,12);
assert.equal(m(all,"PTS_PER40").distribution.length,5);
assert.equal(m(all,"PTS_PER40").median,16);
assert.equal(m(all,"PTS_PER40").mean,14.4);
assert.equal(m(all,"PTS_PER40").sampleSize,5);
assert.equal(m(samePosition,"PTS_PER40").percentile,null);
assert.equal(m(samePosition,"TOV_PER40").percentile,null);
assert.equal(all.trend.length,2);
assert.equal(all.trend[0].metrics.find(m=>m.code==="PTS_PER40").percentile,40);
assert.equal(projectBenchmark(snapshot,{from:"2026-11-01"}).gamesCount,3);
assert.throws(()=>projectBenchmark(snapshot,{from:"2026-11-02",to:"2026-10-01"}));
const small=projectBenchmark({...snapshot,players:players.slice(0,4)});
assert.equal(m(small,"PTS_PER40").percentile,null);
assert.deepEqual(m(small,"PTS_PER40").distribution,[]);
const own=rows.filter(r=>r.player_id==="p2");
assert.equal(aggregatePlayerStats([...own,{...stat("p2","dnp",0),minutes:0,off_reb:0,def_reb:0,fg2_attempted:0,fg3_attempted:0,steals:0,fouls_committed:0,fouls_drawn:0}]).totals.games,6);
assert.equal(aggregatePlayerStats([{...own[0],minutes:null},...own.slice(1)]).totals.minutes,null);
assert.equal(aggregatePlayerStats([{...own[0],minutes:0},...own.slice(1)]).totals.games,null);
assert.equal(aggregatePlayerStats([{...own[0],assists:null},...own.slice(1)]).values.AST_PER40,null);
assert.equal(aggregatePlayerStats([{...own[0],fg2_made:11},...own.slice(1)]).values.EFG_PCT,null);
assert.equal(aggregatePlayerStats([{...own[0],blocks_received:null},...own.slice(1)]).values.PIR_PER40,null);
assert.equal(aggregatePlayerStats([{...own[0],blocks_received:null},...own.slice(1)]).values.EFF_PER40!==null,true);
assert.throws(()=>aggregatePlayerStats([own[0],own[0]]));
const tied=new Map(players.map(p=>[p.id,own.map(r=>({...r,player_id:p.id}))]));
assert.equal(buildTeamBenchmark({targetPlayerId:"p2",statsByPlayer:tied}).metrics[0].percentile,50);
assert.equal(buildSelfBenchmark({earlyStats:own.slice(0,3),recentStats:own.slice(3)})[0].change,0);
assert.equal(estimateNetworkPercentile({sample_size:50,minimum_value:null,p10:0,p25:1,p50:2,p75:3,p90:4,maximum_value:5},2),null);
assert.equal(estimateNetworkPercentile({sample_size:50,minimum_value:0,p10:0,p25:1,p50:2,p75:3,p90:4,maximum_value:5},null),null);
for(const [locale,copy] of Object.entries(PLAYER_INTELLIGENCE_LOCALES)){
 assert.deepEqual(Object.keys(copy),Object.keys(PLAYER_INTELLIGENCE_LOCALES.es));
 const html=renderTeamIntelligence(all,locale,{metric:"PTS_PER40"});
 assert.match(html,/P40/);assert.match(html,/viewBox="0 0 320 90"/);assert.ok(!html.includes("p0"));assert.ok(!html.includes("NaN"));
 assert.ok(!renderDistribution(m(small,"PTS_PER40"),locale).includes("<circle"));
}

// Mock an RLS-bound session; ensure an unlicensed or own-profile role never reads peer rows.
const calls=[];
function client({licensed=true,denyRead=false}={}){
 return {rpc:async(name,args)=>{calls.push({name,args});return {data:name==="iq_saas_entitlement_check"?{allowed:licensed}:[],error:null};},
 from(table){
  const filters=[];calls.push({table,filters});
  const q={select(){return q;},eq(k,v){filters.push([k,v]);return q;},in(k,v){filters.push([k,v]);return q;},order(){return q;},
   range:async()=>({data:table==="games"?[...games,{...games[0],id:"open",play_state:"IN_PROGRESS"},{...games[0],id:"other",team_season_id:"else"}]:
    [...rows,{...rows[0],game_id:"open"},{...rows[0],player_id:"foreign"}],error:denyRead?{message:"forbidden"}:null})};
  return q;
 }};
}
const auth=(role="ENTRENADOR",deniedPlayer="")=>({getAuthenticatedRole:()=>role,getEffectiveRole:()=>role,
 can:(p,c)=>p===Permission.VIEW_BENCHMARKS||p===Permission.VIEW_PLAYER_STATS&&c.playerId!==deniedPlayer,
 canPreview:(p,c)=>p===Permission.VIEW_BENCHMARKS||p===Permission.VIEW_PLAYER_STATS&&c.playerId!==deniedPlayer});
const scope={teamId:"t",teamSeasonId:"s",playerId:"p2",players,team:{category:"CADETE"}};
assert.equal(canViewTeamBenchmark(auth("FAMILIA_TUTOR"),scope),false);
assert.equal(canViewTeamBenchmark(auth(),{...scope,teamSeasonId:null}),false);
await assert.rejects(new BenchmarkService(client(),auth("JUGADOR")).load(scope),/BENCHMARK_DENIED/);
assert.equal(calls.length,0);
await assert.rejects(new BenchmarkService(client({licensed:false}),auth()).load(scope),/BENCHMARK_LICENSE/);
assert.equal(calls.some(c=>c.table),false);
calls.length=0;
const result=await new BenchmarkService(client(),auth("ENTRENADOR","p5")).load(scope);
assert.equal(result.games.length,6);
assert.equal(result.players.length,5);
assert.equal(result.rows.length,30);
assert.ok(calls.find(c=>c.table==="games").filters.some(([k,v])=>k==="team_season_id"&&v==="s"));
assert.ok(calls.find(c=>c.table==="player_game_stats").filters.some(([k,v])=>k==="player_id"&&!v.includes("p5")));
await assert.rejects(new BenchmarkService(client({denyRead:true}),auth()).load(scope),/BENCHMARK_READ_FAILED/);
const statsView=await readFile(new URL("../views/PlayerStatsView.js",import.meta.url),"utf8");
assert.match(statsView,/data-player-intelligence/);assert.doesNotMatch(statsView,/pts:\s*5\.2,\s*reb:\s*3\.5/);
const player360=await readFile(new URL("../views/Player360View.js",import.meta.url),"utf8");
assert.match(player360,/\["evaluation", "objective", "development", "analytics", "benchmark"/);
assert.match(player360,/benchmarkPanel\.mount\(container\.querySelector\("\[data-player360-intelligence\]"\)\)/);
const privateView=await readFile(new URL("../views/commercial/IndividualProgressV94View.js",import.meta.url),"utf8");
assert.match(privateView,/scopes\.every\(s=>s\.game_access===true\)/);
console.log("PLAYER_INTELLIGENCE_V96_OK");
