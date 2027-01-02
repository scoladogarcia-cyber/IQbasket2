/** V100: read-only projection of an authorized player's sporting evidence.
 * Rates are computed by BenchmarkEngine, never from rounded display values.
 * Additional descriptive indicators neither invent missing denominators nor
 * reinterpret a style (shot mix) as a strength or weakness. */
import {aggregatePlayerStats} from "./BenchmarkEngine.js";
import {isFinishedGame,valuation} from "../commercial/PackageDashboardMetrics.js";
import {buildGameShotMaps} from "../analytics/GameReportShotMaps.js";
const id=v=>String(v??"");
const finite=Number.isFinite;
const number=v=>v!==null&&v!==undefined&&v!==""&&typeof v!=="boolean"&&finite(Number(v))&&Number(v)>=0?Number(v):null;
const read=(r,...ks)=>number(ks.map(k=>r[k]).find(v=>v!==null&&v!==undefined&&v!==""));
const sum=vs=>vs.every(finite)?vs.reduce((a,b)=>a+b,0):null;
const ratio=(a,b,k=1)=>finite(a)&&finite(b)&&b>0?a/b*k:null;
const date=g=>String(g.date??g.game_date??"").slice(0,10);
const completeGame=g=>isFinishedGame(g)&&g.capture_detail!=="RESULT_ONLY";

function totalsFor(rows){
 if(!rows.length)return null;
 try{
  const a=aggregatePlayerStats(rows),t=a.totals;
  const active=rows.filter(r=>read(r,"minutes","minutesPlayed")>0);
  const known=t.games!==null;
  const total=(...ks)=>known?sum(active.map(r=>read(r,...ks))):null;
  const pir=known?sum(active.map(r=>valuation(r,"pir"))):null;
  const eff=known?sum(active.map(r=>valuation(r,"efficiency"))):null;
  const fga=sum([t.fg2a,t.fg3a]),actions=sum([fga,finite(t.fta)?0.44*t.fta:null,t.tov]);
  const shot=(label,m,a,weight,madeKey,attemptKey)=> {
    const valid=finite(m)&&finite(a)&&m<=a&&active.every(r=>{const made=read(r,madeKey),attempted=read(r,attemptKey);return made!==null&&attempted!==null&&made<=attempted;});
    return {label,made:valid?m:null,attempts:valid?a:null,pct:valid?ratio(m,a,100):null,
      madePerGame:valid?ratio(m,t.games):null,attemptsPerGame:valid?ratio(a,t.games):null,
      pointShare:valid?ratio(m*weight,t.points,100):null};
  };
  return {games:t.games,minutes:t.minutes,points:t.points,rebounds:t.reb,assists:t.ast,pir,eff,values:a.values,
   averages:{minutes:ratio(t.minutes,t.games),points:ratio(t.points,t.games),rebounds:ratio(t.reb,t.games),assists:ratio(t.ast,t.games),pir:ratio(pir,t.games),eff:ratio(eff,t.games)},
   shots:[shot("Tiros de 2",t.fg2m,t.fg2a,2,"fg2_made","fg2_attempted"),shot("Triples",t.fg3m,t.fg3a,3,"fg3_made","fg3_attempted"),shot("Tiros libres",t.ftm,t.fta,1,"ft_made","ft_attempted")],
   profile:{threeRate:ratio(t.fg3a,fga,100),freeThrowRate:ratio(t.fta,fga,100),astTo:ratio(t.ast,t.tov),turnoverRate:ratio(t.tov,actions,100),finishingActions40:ratio(actions,t.minutes,40),
    offensiveRebounds:total("off_reb","rebounds_offensive"),defensiveRebounds:total("def_reb","rebounds_defensive"),
    foulsDrawn:total("fouls_drawn","fouls_received"),foulsCommitted:total("fouls_committed"),blocksReceived:total("blocks_received")},
   fga,fta:t.fta,coverage:rows.length};
 }catch{return null;}
}

/** History comes exclusively from the existing authorized individual-history RPC.
 * A row belongs to one named team/season. Do not mix contexts to manufacture a
 * competitive comparison, or double-count a match across seasons. */
export function projectScoutingHistory(history){
 if(history?.allowed!==true||!Array.isArray(history.seasons)||!Array.isArray(history.games))return [];
 const all=new Map();
 for(const s of history.seasons){
  if(s.game_access!==true||!s.team_season_id||all.has(id(s.team_season_id)))continue;
  const rows=history.games.filter(r=>id(r.team_season_id)===id(s.team_season_id)&&id(r.season_id)===id(s.season_id));
  const stats=totalsFor(rows);
  if(!stats||!stats.games)continue;
  const training=s.training_access===true&&Array.isArray(history.training)?history.training.filter(r=>id(r.team_season_id)===id(s.team_season_id)&&["PRESENT","PARTIAL"].includes(r.attendance_status)):null;
  const trainingMinutes=training?.length&&new Set(training.map(r=>id(r.training_session_id))).size===training.length?sum(training.map(r=>number(r.minutes))):null;
  all.set(id(s.team_season_id),{trainingSessions:training?.length||null,trainingMinutes,season:String(s.season_name??"Temporada"),team:String(s.team_name??"Equipo"),start:String(s.season_start??""),...stats});
 }
 return [...all.values()].sort((a,b)=>a.start.localeCompare(b.start)||a.season.localeCompare(b.season)||a.team.localeCompare(b.team));
}

/** Source snapshot must be authorized before invoking. Discard out-of-scope
 * rows/events defensively; no other player IDs or raw observations are returned. */
export function buildScoutingReport({player,games=[],stats=[],events=[],intelligence=null,history=null,teamName="",seasonName="",category="",photo=""}={}){
 const pid=id(player?.id??player?.player_id);
 if(!pid)throw Error("Jugador obligatorio.");
 const closed=games.filter(completeGame);
 const gameIds=new Set(closed.map(g=>id(g.id)));
 if(gameIds.size!==closed.length)throw Error("Partidos duplicados en el informe.");
 const own=stats.filter(r=>id(r.player_id??r.playerId)===pid&&gameIds.has(id(r.game_id??r.gameId)));
 const totals=totalsFor(own);
 const byGame=new Map();
 for(const r of own){const key=id(r.game_id??r.gameId);if(byGame.has(key))throw Error("Acta individual duplicada.");byGame.set(key,r);}
 const chronological=[...closed].sort((a,b)=>date(a).localeCompare(date(b))||id(a.id).localeCompare(id(b.id))).map(g=>{
  const r=byGame.get(id(g.id)),one=r?totalsFor([r]):null,played=one?.games===1;
  return {date:date(g),opponent:String(g.opponent??g.opponent_name??""),minutes:one?.minutes??null,
   points:played?one.points:null,pir:played?one.pir:null,ts:played?one.values.TS_PCT:null,played};
 });
 // Map only recorded own field shots with coordinates, not extrapolated acta totals.
 const ownEvents=events.filter(e=>id(e.player_id??e.playerId)===pid&&gameIds.has(id(e.game_id??e.gameId)));
 const map=buildGameShotMaps(ownEvents).our;
 const name=[player.first_name??player.firstName,player.last_name??player.lastName].filter(Boolean).join(" ")||player.name||"Jugador";
 const from=chronological[0]?.date||"",to=chronological.at(-1)?.date||"";
 const birth=String(player.birth_date??player.birthDate??"").slice(0,10);
 const age=/^\d{4}-\d{2}-\d{2}$/.test(birth)&&/^\d{4}-\d{2}-\d{2}$/.test(to)&&birth<=to
   ?Number(to.slice(0,4))-Number(birth.slice(0,4))-(to.slice(5)<birth.slice(5)?1:0):null;
 const trajectory=projectScoutingHistory(history);
 return {name:String(name),photo,jersey:player.jersey??player.number??null,age,position:intelligence?.position??null,
   height:number(player.height_cm??player.heightCm),weight:number(player.weight_kg??player.weightKg),
   teamName:String(teamName),seasonName:String(seasonName),category:String(category),from,to,selected:games.length,closed:closed.length,
   matchesWithActa:own.length,totals,chronological,map,intelligence,trajectory,historyAvailable:history?.allowed===true};
}
