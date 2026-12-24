/** Objective basketball benchmarking. Missing observations are never zero-filled.
 * Calculations use totals (not averages of percentages) and one observation per game.
 */
import { valuation } from "../commercial/PackageDashboardMetrics.js";

export const BENCHMARK_METRICS=Object.freeze([
  {code:"PTS_PER40",label:"Puntos / 40",higher:true,minGames:3,minMinutes:30},
  {code:"REB_PER40",label:"Rebotes / 40",higher:true,minGames:3,minMinutes:30},
  {code:"AST_PER40",label:"Asistencias / 40",higher:true,minGames:3,minMinutes:30},
  {code:"STL_PER40",label:"Robos / 40",higher:true,minGames:3,minMinutes:30},
  {code:"BLK_PER40",label:"Tapones / 40",higher:true,minGames:3,minMinutes:30},
  {code:"TOV_PER40",label:"Pérdidas / 40",higher:false,minGames:3,minMinutes:30},
  {code:"EFG_PCT",label:"eFG%",higher:true,minGames:3,minAttempts:15},
  {code:"TS_PCT",label:"TS%",higher:true,minGames:3,minAttempts:15},
  {code:"THREE_PCT",label:"3P%",higher:true,minGames:3,minThreeAttempts:8},
  {code:"PIR_PER40",label:"PIR / 40",higher:true,minGames:3,minMinutes:30},
  {code:"EFF_PER40",label:"FIBA / 40",higher:true,minGames:3,minMinutes:30}
]);
export const MIN_TEAM_SAMPLE=5;
const number=v=>v!==null&&v!==undefined&&v!==""&&typeof v!=="boolean"&&Number.isFinite(Number(v))?Number(v):null;
const nonnegative=v=>number(v)!==null&&number(v)>=0?number(v):null;
const read=(r,...keys)=>nonnegative(keys.map(k=>r[k]).find(v=>v!==null&&v!==undefined&&v!==""));
const sum=vs=>vs.every(Number.isFinite)?vs.reduce((a,b)=>a+b,0):null;
const round=(v,d=1)=>Number.isFinite(v)?Math.round(v*10**d)/10**d:null;
const ratio=(a,b,k)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*k:null;
export const ratePer40=(total,minutes)=>ratio(total,minutes,40);
const gameId=r=>String(r.game_id??r.gameId??"");
const evidence=r=>["points","fg2_attempted","fg3_attempted","ft_attempted","off_reb","def_reb","rebounds_offensive","rebounds_defensive","assists","steals","blocks_made","blocks","blocks_received","turnovers","fouls_committed","fouls_drawn"].some(k=>read(r,k)>0);
/** Keep uncertain participation so a contradiction cannot improve a percentile. */
export const benchmarkParticipation=r=>read(r,"minutes","minutesPlayed")===null||read(r,"minutes","minutesPlayed")>0||evidence(r);

export const median=values=>{
  const a=[...values].filter(Number.isFinite).sort((x,y)=>x-y);
  return a.length?(a[Math.floor((a.length-1)/2)]+a[Math.ceil((a.length-1)/2)])/2:null;
};

export function aggregatePlayerStats(stats=[]){
  const rows=Array.isArray(stats)?stats:[];
  const ids=new Set();
  for(const r of rows){
    const id=gameId(r);
    if(id&&ids.has(id))throw Error("BENCHMARK_DUPLICATE_GAME");
    if(id)ids.add(id);
  }
  // An unknown minute value makes participation uncertain. Zero is DNP.
  const unknown=rows.some(r=>read(r,"minutes","minutesPlayed")===null||(read(r,"minutes","minutesPlayed")===0&&evidence(r)));
  const active=rows.filter(r=>read(r,"minutes","minutesPlayed")>0);
  const total=(...keys)=>unknown?null:sum(active.map(r=>read(r,...keys)));
  const shots=(made,attempted)=>active.every(r=> {
    const m=read(r,made),a=read(r,attempted);
    return m!==null&&a!==null&&m<=a;
  });
  const t={games:unknown?null:active.length,minutes:total("minutes","minutesPlayed"),points:total("points"),
    reb:sum([total("off_reb","rebounds_offensive"),total("def_reb","rebounds_defensive")]),
    ast:total("assists"),stl:total("steals"),blk:total("blocks_made","blocks"),tov:total("turnovers"),
    fg2m:total("fg2_made"),fg2a:total("fg2_attempted"),fg3m:total("fg3_made"),fg3a:total("fg3_attempted"),
    ftm:total("ft_made"),fta:total("ft_attempted")};
  const fieldShots=shots("fg2_made","fg2_attempted")&&shots("fg3_made","fg3_attempted");
  const fga=sum([t.fg2a,t.fg3a]),per40=v=>ratePer40(v,t.minutes);
  const efg=fieldShots?ratio(sum([t.fg2m,t.fg3m===null?null:1.5*t.fg3m]),fga,100):null;
  const tsa=sum([fga,t.fta===null?null:0.44*t.fta]);
  const ts=fieldShots&&shots("ft_made","ft_attempted")?ratio(t.points,tsa===null?null:2*tsa,100):null;
  const three=shots("fg3_made","fg3_attempted")?ratio(t.fg3m,t.fg3a,100):null;
  const values={PTS_PER40:per40(t.points),REB_PER40:per40(t.reb),AST_PER40:per40(t.ast),
    STL_PER40:per40(t.stl),BLK_PER40:per40(t.blk),TOV_PER40:per40(t.tov),EFG_PCT:efg,TS_PCT:ts,THREE_PCT:three,
    PIR_PER40:per40(unknown?null:sum(active.map(r=>valuation(r,"pir")))),
    EFF_PER40:per40(unknown?null:sum(active.map(r=>valuation(r,"efficiency"))))};
  return {totals:t,values};
}

export function eligible(metric,agg){
  const t=agg.totals;
  if(!Number.isFinite(t.games)||t.games<(metric.minGames||0)||!Number.isFinite(t.minutes)||t.minutes<(metric.minMinutes||0))return false;
  const attempts=sum([t.fg2a,t.fg3a]);
  if(metric.minAttempts&&(!Number.isFinite(attempts)||attempts<metric.minAttempts))return false;
  if(metric.minThreeAttempts&&(!Number.isFinite(t.fg3a)||t.fg3a<metric.minThreeAttempts))return false;
  return Number.isFinite(agg.values[metric.code]);
}
/** One reference per eligible OTHER player, weighted equally. Target never belongs
 * to values. Use the same midrank percentile in plots, reports and trends. */
export function summarizePeers(values,target,higher=true){
  const peers=values.filter(Number.isFinite);
  if(peers.length<MIN_TEAM_SAMPLE||!Number.isFinite(target))return null;
  const favorable=(peers.filter(v=>higher?v<target:v>target).length+peers.filter(v=>v===target).length/2)/peers.length;
  return {mean:peers.reduce((a,b)=>a+b,0)/peers.length,median:median(peers),sampleSize:peers.length,favorable,percentile:round(favorable*100,0)};
}
export function buildTeamBenchmark({targetPlayerId,statsByPlayer=new Map()}={}){
  const aggregates=new Map([...statsByPlayer].map(([id,stats])=>{
    try{return [String(id),aggregatePlayerStats(stats)];}catch{return [String(id),null];}
  }));
  const targetId=String(targetPlayerId),target=aggregates.get(targetId);
  if(!target)return {metrics:[],sampleSize:0};
  const others=[...aggregates].filter(([id,a])=>id!==targetId&&a).map(([,a])=>a);
  const metrics=BENCHMARK_METRICS.map(metric=>{
    if(!eligible(metric,target))return {...metric,value:null,percentile:null,sampleSize:0,status:"INSUFFICIENT_PLAYER_SAMPLE",distribution:[]};
    const peers=others.filter(a=>eligible(metric,a)).map(a=>a.values[metric.code]).sort((a,b)=>a-b);
    const summary=summarizePeers(peers,target.values[metric.code],metric.higher);
    return {...metric,value:round(target.values[metric.code]),percentile:summary?.percentile??null,
      sampleSize:peers.length,status:summary?"READY":"SMALL_TEAM_SAMPLE",distribution:summary?peers:[],
      targetRaw:target.values[metric.code],median:summary?.median??null,mean:summary?.mean??null};
  });
  return {metrics,sampleSize:others.length,totals:target.totals};
}
export function buildSelfBenchmark({earlyStats=[],recentStats=[]}={}){
  const early=aggregatePlayerStats(earlyStats),recent=aggregatePlayerStats(recentStats);
  return BENCHMARK_METRICS.map(metric=>({
    ...metric,early:eligible(metric,early)?round(early.values[metric.code]):null,recent:eligible(metric,recent)?round(recent.values[metric.code]):null,
    change:eligible(metric,early)&&eligible(metric,recent)?round(recent.values[metric.code]-early.values[metric.code]):null
  }));
}
/** Cumulative season-to-date percentile at each month, using the same peer cohort. */
export function buildBenchmarkTrend({targetPlayerId,statsByPlayer,dates}){
  const months=[...new Set([...dates.values()].filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).map(d=>d.slice(0,7)))].sort();
  return months.map(month=>{
    const map=new Map([...statsByPlayer].map(([id,rows])=>[id,rows.filter(r=>{const day=dates.get(gameId(r));return day&&day.slice(0,7)<=month;})]));
    return {month,metrics:buildTeamBenchmark({targetPlayerId,statsByPlayer:map}).metrics.map(m=>({code:m.code,percentile:m.percentile,sampleSize:m.sampleSize}))};
  });
}
export function estimateNetworkPercentile(snapshot={},target,higher=true){
  if(number(target)===null||networkReliability(snapshot?.sample_size)==="HIDDEN")return null;
  const points=[[snapshot.minimum_value,0],[snapshot.p10,10],[snapshot.p25,25],[snapshot.p50,50],[snapshot.p75,75],[snapshot.p90,90],[snapshot.maximum_value,100]];
  if(points.some(([v])=>number(v)===null))return null;
  const p=points.map(([v,q])=>[number(v),q]);
  if(p.some(([v],i)=>i&&v<p[i-1][0]))return null;
  const x=number(target),ties=p.filter(([v])=>v===x);
  let raw;
  if(ties.length)raw=median(ties.map(([,q])=>q));
  else if(x<p[0][0])raw=0;
  else if(x>p.at(-1)[0])raw=100;
  else { const i=p.findIndex(([v])=>v>x),[x1,p1]=p[i-1],[x2,p2]=p[i];raw=p1+(x-x1)/(x2-x1)*(p2-p1); }
  return round(higher?raw:100-raw,0);
}
export function networkReliability(n){
  const size=Number(n)||0;
  return size<20?"HIDDEN":size<50?"PROVISIONAL":size<100?"REASONABLE":"ROBUST";
}
export default {BENCHMARK_METRICS,aggregatePlayerStats,buildTeamBenchmark,buildSelfBenchmark,estimateNetworkPercentile,networkReliability};
