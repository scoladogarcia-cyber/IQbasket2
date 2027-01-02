/** V104: possession-adjusted match intelligence. All inputs are scoped, raw,
 * authorized observations. Missing/contradictory inputs never become zero.
 * No assumed opponent pace or synthetic lineup possession counts. */
import {isFinishedGame,scoreFor,scoreAgainst,dateOf,inPeriod} from "../commercial/PackageDashboardMetrics.js";
import {aggregatePlayerStats} from "./BenchmarkEngine.js";
const id=v=>String(v??"");
const number=v=>v!==null&&v!==undefined&&v!==""&&typeof v!=="boolean"&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const read=(r,...keys)=>number(keys.map(k=>r?.[k]).find(v=>v!==null&&v!==undefined&&v!==""));
const sum=vs=>vs.every(Number.isFinite)?vs.reduce((a,b)=>a+b,0):null;
const div=(a,b,k=1)=>Number.isFinite(a)&&Number.isFinite(b)&&b>0?a/b*k:null;
const fields={m2:["fg2_made","fg2Made"],a2:["fg2_attempted","fg2Attempted"],m3:["fg3_made","fg3Made"],a3:["fg3_attempted","fg3Attempted"],ftm:["ft_made","ftMade"],fta:["ft_attempted","ftAttempted"],or:["off_reb","rebounds_offensive","offReb"],dr:["def_reb","rebounds_defensive","defReb"],tov:["turnovers","tov"],pts:["points"],min:["minutes","minutesPlayed"]};
const getFields=r=>Object.fromEntries(Object.entries(fields).map(([k,keys])=>[k,read(r,...keys)]));
const regMinutes=g=>{const n=read(g,"periods_count","periodsCount"),m=read(g,"period_minutes","periodMinutes");return n>0&&m>0&&Number.isInteger(n)&&n<=8&&m<=20?n*m:null;};
function gameMinutes(g){
 const reg=regMinutes(g),ot=read(g,"overtime_count","overtimeCount")??(g.has_overtime===false?0:null);
 if(reg===null||ot===null||!Number.isInteger(ot)||ot>10||(g.has_overtime===true&&ot===0))return null;
 return reg+5*ot;
}
const possession=s=>{const p=sum([s.fga,s.fta===null?null:0.44*s.fta,s.tov,s.or===null?null:-s.or]);return p>0?p:null;};
const shotValid=r=>[r.m2,r.a2,r.m3,r.a3,r.ftm,r.fta].every(Number.isFinite)&&r.m2<=r.a2&&r.m3<=r.a3&&r.ftm<=r.fta&&2*r.m2+3*r.m3+r.ftm===r.pts;
function ownBox(rows,game){
 const mins=gameMinutes(game),ids=rows.map(r=>id(r.player_id??r.playerId));
 if(!rows.length||ids.some(x=>!x)||new Set(ids).size!==ids.length)return null;
 const mapped=rows.map(getFields);
 if(!mapped.every(r=>Object.values(r).every(Number.isFinite)&&shotValid(r)&&!(r.min===0&&Object.entries(r).some(([k,v])=>k!=="min"&&v>0))))return null;
 const t=Object.fromEntries(Object.keys(fields).map(k=>[k,sum(mapped.map(r=>r[k]))]));
 if(t.pts!==scoreFor(game)||mins===null||mapped.some(r=>r.min>mins)||Math.abs(t.min-5*mins)>5)return null;
 return {...t,fga:t.a2+t.a3,fgm:t.m2+t.m3};
}
function rivalBox(row,game){
 if(!row)return null;
 const pts=scoreAgainst(game),m2=read(row,"opp_fg2_made"),m3=read(row,"opp_fg3_made"),ftm=read(row,"opp_ft_made"),fta=read(row,"opp_ft_attempted"),a2=read(row,"opp_fg2_attempted"),a3=read(row,"opp_fg3_attempted");
 const split=sum([a2,a3]),total=read(row,"opp_fg_attempted"),fga=total??split;
 const or=read(row,"opp_off_reb"),dr=read(row,"opp_def_reb"),tov=read(row,"opp_turnovers");
 // Score reconciliation and actual attempts mandatory. A default zero aggregate
 // or opponent scoring events alone do not establish recorded possessions.
 if(![pts,m2,m3,ftm,fta,fga,or,tov].every(Number.isFinite)||fga<=0||m2+m3>fga||ftm>fta||2*m2+3*m3+ftm!==pts)return null;
 if(split!==null&&(split!==fga||m2>a2||m3>a3))return null;
 if(read(row,"opp_points")!==null&&read(row,"opp_points")!==pts)return null;
 return {pts,m2,m3,ftm,fta,fga,fgm:m2+m3,or,dr,tov};
}
function factor(s,o){
 if(!s)return null;
 return {efg:div(s.fgm+0.5*s.m3,s.fga,100),tov:div(s.tov,s.fga+0.44*s.fta+s.tov,100),orb:o?div(s.or,sum([s.or,o.dr]),100):null,ftr:div(s.fta,s.fga,100)};
}
/** Recorded opponent events can establish counts, but not unrecorded misses
 * or complete rebounding coverage. Require scoreboard reconciliation and
 * unique persisted event identities; absence of a category is unknown. */
export const RECORDED_OPPONENT_ACTIONS=Object.freeze(["opp_pts","opp_points","opp_fg2_made","opp_fg3_made","opp_ft_made","opp_oreb","opp_dreb","opp_tov"]);
function opponentRecorded(game,events){
 const relevant=events.filter(e=>id(e.game_id??e.gameId)===id(game.id)&&RECORDED_OPPONENT_ACTIONS.includes(String(e.action_type??"").toLowerCase()));
 const keys=relevant.map(e=>id(e.id));
 if(!relevant.length||keys.some(k=>!k)||new Set(keys).size!==keys.length)return null;
 const scoring=relevant.filter(e=>["opp_pts","opp_points","opp_fg2_made","opp_fg3_made","opp_ft_made"].includes(String(e.action_type).toLowerCase()));
 const points=scoring.map(e=>{const code=String(e.action_type).toLowerCase(),pts=number(e.points);return ["opp_pts","opp_points"].includes(code)?pts:code==="opp_fg2_made"?2:code==="opp_fg3_made"?3:1;});
 if(!points.length||points.some(v=>![1,2,3].includes(v))||sum(points)!==scoreAgainst(game))return null;
 const observed=k=>relevant.filter(e=>String(e.action_type).toLowerCase()===k).length||null;
 return {or:observed("opp_oreb"),dr:observed("opp_dreb"),tov:observed("opp_tov"),m2:points.filter(v=>v===2).length,m3:points.filter(v=>v===3).length,ftm:points.filter(v=>v===1).length};
}
export function matchEvidence(game,rows=[],aggregate=null,events=[]){
 const base={id:id(game.id),date:dateOf(game),opponent:String(game.opponent??game.opponent_name??""),regulation:regMinutes(game),duration:gameMinutes(game),finished:isFinishedGame(game),scheduled:["SCHEDULED","READY"].includes(String(game.play_state??"").toUpperCase()),points:scoreFor(game),against:scoreAgainst(game),own:null,rival:null,ownPoss:null,rivalPoss:null,pace40:null,ownPace40:null,ortg:null,drtg:null,net:null,ownFactors:null,rivalFactors:null,recorded:null,defenseProxy:null,netProxy:null};
 if(!base.finished||game.capture_detail==="RESULT_ONLY"||!Number.isFinite(base.points)||!Number.isFinite(base.against)||base.points<0||base.against<0)return base;
 const own=ownBox(rows.filter(r=>id(r.game_id??r.gameId)===base.id),game);
 const rival=aggregate&&id(aggregate.game_id)===base.id?rivalBox(aggregate,game):null;
 const ownPoss=own?possession(own):null,rivalPoss=rival?possession(rival):null;
 const ortg=div(base.points,ownPoss,100),drtg=div(base.against,rivalPoss,100),defenseProxy=div(base.against,ownPoss,100);
 return {...base,own,rival,ownPoss,rivalPoss,ortg,drtg,defenseProxy,netProxy:ortg!==null&&defenseProxy!==null?ortg-defenseProxy:null,recorded:opponentRecorded(game,events),net:ortg!==null&&drtg!==null?ortg-drtg:null,ownPace40:div(ownPoss,base.duration,40),pace40:ownPoss!==null&&rivalPoss!==null?div((ownPoss+rivalPoss)/2,base.duration,40):null,ownFactors:factor(own,rival),rivalFactors:factor(rival,own)};
}
function rate(rows,pts,poss){return rows.length?div(sum(rows.map(r=>r[pts])),sum(rows.map(r=>r[poss])),100):null;}
export function summarizeMatches(rows){
 const own=rows.filter(r=>r.ownPoss!==null),rival=rows.filter(r=>r.rivalPoss!==null),pair=rows.filter(r=>r.ownPoss!==null&&r.rivalPoss!==null);
 const pace=(rs,fn)=>rs.length?div(sum(rs.map(fn)),sum(rs.map(r=>r.duration)),40):null;
 const pairO=rate(pair,"points","ownPoss"),pairD=rate(pair,"against","rivalPoss");
 const pool=(rs,key)=>rs.length?Object.fromEntries(["pts","fgm","fga","m3","fta","tov","or","dr"].map(k=>[k,sum(rs.map(r=>r[key][k]))])):null;
 // Compute Four Factors from exactly the games with corresponding denominators.
 const o=pool(own,"own"),v=pool(rival,"rival"),op=pool(pair,"own"),vp=pool(pair,"rival");
 const of=factor(o,null),vf=factor(v,null);
 if(of&&pair.length)of.orb=div(op.or,sum([op.or,vp.dr]),100);
 if(vf&&pair.length)vf.orb=div(vp.or,sum([vp.or,op.dr]),100);
 // Rebound shares use the same subset per denominator, and remain labeled
 // as recorded-event estimates independently of complete paired box scores.
 const rec=rows.filter(r=>r.recorded&&r.ownPoss!==null);
 const observedShare=(ownKey,rivalKey)=>{const subset=rec.filter(r=>Number.isFinite(r.recorded[rivalKey]));const a=sum(subset.map(r=>r.own[ownKey])),b=sum(subset.map(r=>r.recorded[rivalKey]));return {own:a,rival:b,n:subset.length};};
 const oShare=observedShare("or","dr"),rShare=observedShare("dr","or");
 const losses=rec.filter(r=>Number.isFinite(r.recorded.tov));
 const recorded={games:rec.length,ownOrb:div(oShare.own,sum([oShare.own,oShare.rival]),100),ownOrbCount:oShare.n,rivalOrb:div(rShare.rival,sum([rShare.own,rShare.rival]),100),rivalOrbCount:rShare.n,rivalTurnovers:losses.length?sum(losses.map(r=>r.recorded.tov)):null,turnoverCount:losses.length};
 const defenseProxy=rate(own,"against","ownPoss"),attack=rate(own,"points","ownPoss");
 return {recorded,netProxy:attack!==null&&defenseProxy!==null?attack-defenseProxy:null,defenseProxy,games:rows.filter(r=>r.finished).length,ownCount:own.length,rivalCount:rival.length,pairCount:pair.length,ortg:rate(own,"points","ownPoss"),drtg:rate(rival,"against","rivalPoss"),net:pairO!==null&&pairD!==null?pairO-pairD:null,pace40:pace(pair,r=>(r.ownPoss+r.rivalPoss)/2),ownPace40:pace(own,r=>r.ownPoss),ownFactors:of,rivalFactors:vf,pairedOwnFactors:factor(op,vp),pairedRivalFactors:factor(vp,op)};
}
export function buildMatchIntelligence(games=[],stats=[],aggregates=[],events=[]){
 const unique=new Set(),dupes=new Set(),map=new Map();
 for(const a of aggregates){const k=id(a.game_id);if(map.has(k))dupes.add(k);else map.set(k,a);}
 const rows=[];
 for(const g of games){const k=id(g.id);if(!k||unique.has(k))throw Error("MATCH_INTELLIGENCE_DUPLICATE_GAME");unique.add(k);rows.push(matchEvidence(g,stats,dupes.has(k)?null:map.get(k),events));}
 rows.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 return {rows,summary:summarizeMatches(rows)};
}
/** Pre-game reference excludes the selected game, later games and same-day
 * games (order unknown). Historical opponent-name matches are only a labeled
 * head-to-head proxy; require three separate observations on both sides. */
export function scenarioReference(model,targetId){
 const target=model.rows.find(r=>r.id===targetId);
 if(!target||!target.date||!target.regulation)return null;
 const key=s=>s.trim().toLocaleLowerCase("es");
 const before=model.rows.filter(r=>r.finished&&r.date<target.date&&r.regulation===target.regulation);
 const same=target.opponent.trim()?before.filter(r=>key(r.opponent)===key(target.opponent)):[];
 const other=before.filter(r=>!same.includes(r));
 const own=summarizeMatches(other.filter(r=>r.net!==null)),opp=summarizeMatches(same.filter(r=>r.net!==null));
 return {ownCount:own.pairCount,opponentCount:opp.pairCount,regulation:target.regulation,
  pace:own.pairCount>=3&&opp.pairCount>=3?(own.pace40+opp.pace40)/2*target.regulation/40:null,
  attack:own.pairCount>=3&&opp.pairCount>=3?(own.ortg+opp.ortg)/2:null,
  defense:own.pairCount>=3&&opp.pairCount>=3?(own.drtg+opp.drtg)/2:null};
}
/** Own-team baseline, a separate estimate: opponent possessions unavailable.
 * It never becomes a rival rating or a crossed opponent reference. */
export function ownScenarioReference(model,targetId){
 const target=model.rows.find(r=>r.id===targetId);
 if(!target?.date||!target.regulation)return null;
 const prior=model.rows.filter(r=>r.finished&&r.date<target.date&&r.regulation===target.regulation&&r.ownPoss!==null);
 if(prior.length<3)return null;
 const s=summarizeMatches(prior);
 return {ownCount:prior.length,pace:s.ownPace40*target.regulation/40,attack:s.ortg,defense:s.defenseProxy};
}
/** Explicit manual/calibrated scenario, not probability or guarantee. */
export function simulateMatch({pace,attack,defense}={}){
 const p=number(pace),a=number(attack),d=number(defense);
 if(p===null||a===null||d===null||p<=0||p>200||a>300||d>300)return null;
 return {pace:p,attack:a,defense:d,points:p*a/100,against:p*d/100,total:p*(a+d)/100,margin:p*(a-d)/100};
}
export function reviewScenario(snapshot,observed){
 if(!snapshot||!observed?.finished||observed.duration!==observed.regulation||observed.ownPoss===null||observed.rivalPoss===null||observed.points===null||observed.against===null)return null;
 const forecast=simulateMatch(snapshot);if(!forecast)return null;
 const actualPace=(observed.ownPoss+observed.rivalPoss)/2;
 const actualCombined=div(observed.points+observed.against,actualPace,100),baseline=forecast.attack+forecast.defense;
 return {actualTotal:observed.points+observed.against,error:observed.points+observed.against-forecast.total,pace:actualPace,paceEffect:(actualPace-forecast.pace)*baseline/100,efficiencyEffect:actualPace*(actualCombined-baseline)/100};
}
/** Private profile projection uses ONLY the subject's rows from its
 * server-authorized history. Personal actions are not team possessions. */
export function personalMatchIntelligence(snapshot,selection={}){
 if(snapshot?.allowed!==true)return null;
 const contexts=(snapshot.seasons||[]).filter(s=>(!selection.seasonId||s.season_id===selection.seasonId)&&(!selection.teamSeasonId||s.team_season_id===selection.teamSeasonId));
 if(!contexts.length||contexts.some(s=>s.game_access!==true))return null;
 const rows=(snapshot.games||[]).filter(r=>contexts.some(s=>s.team_season_id===r.team_season_id&&s.season_id===r.season_id)&&inPeriod(r,selection.from,selection.to));
 return personalFromRows(rows,contexts.length===1);
}
export function personalFromRows(rows,singleContext=true){
 if(!rows.length)return null;
 let a;try{a=aggregatePlayerStats(rows);}catch{return null;}
 const t=a.totals,actions=sum([t.fg2a,t.fg3a,t.fta===null?null:0.44*t.fta,t.tov]);
 const validShots=rows.filter(r=>read(r,"minutes","minutesPlayed")>0).every(r=>shotValid(getFields(r)));
 const personal={games:t.games,minutes:t.minutes,points40:a.values.PTS_PER40,efg:a.values.EFG_PCT,ts:validShots?a.values.TS_PCT:null,turnoverRate:div(t.tov,actions,100),actions40:div(actions,t.minutes,40),attempts:sum([t.fg2a,t.fg3a]),trend:null};
 const ordered=[...rows].filter(r=>read(r,"minutes")>0&&/^\d{4}-\d{2}-\d{2}$/.test(dateOf(r))).sort((a,b)=>dateOf(a).localeCompare(dateOf(b))||id(a.game_id).localeCompare(id(b.game_id)));
 if(singleContext&&t.games!==null&&ordered.length>=6){
  const first=personalFromRows(ordered.slice(0,Math.floor(ordered.length/2)),false),last=personalFromRows(ordered.slice(Math.floor(ordered.length/2)),false);
  if(first?.attempts>=15&&last?.attempts>=15&&first.efg!==null&&last.efg!==null)personal.trend={before:first.efg,after:last.efg,change:last.efg-first.efg};
 }
 return personal;
}
