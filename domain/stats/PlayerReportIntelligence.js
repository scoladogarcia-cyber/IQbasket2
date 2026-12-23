/**
 * Individual report evidence. Uses the same raw-acta calculations as benchmarking.
 * No individual peer identity/distribution ever leaves this projection.
 */
import { aggregatePlayerStats, BENCHMARK_METRICS, eligible, summarizePeers, buildSelfBenchmark, MIN_TEAM_SAMPLE } from "./BenchmarkEngine.js";
import { isFinishedGame } from "../commercial/PackageDashboardMetrics.js";

export const MIN_REPORT_PEERS = MIN_TEAM_SAMPLE; // excludes the subject
const id = value => String(value ?? "");
const round = value => Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
const gameDate = game => String(game.date ?? game.game_date ?? "").slice(0,10);

const roles = {
  PG:["AST_PER40","TOV_PER40","EFG_PCT","STL_PER40"],
  SG:["EFG_PCT","THREE_PCT","TOV_PER40","STL_PER40"],
  SF:["EFG_PCT","REB_PER40","STL_PER40","THREE_PCT"],
  PF:["REB_PER40","BLK_PER40","EFG_PCT","TOV_PER40"],
  C:["REB_PER40","BLK_PER40","EFG_PCT","TOV_PER40"]
};
export function reportPosition(value) {
  const pos=String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toUpperCase().replace(/[^A-Z0-9]/g,"");
  return ({PG:"PG",BASE:"PG",POINTGUARD:"PG",1:"PG",SG:"SG",ESCOLTA:"SG",SHOOTINGGUARD:"SG",2:"SG",
    SF:"SF",ALERO:"SF",SMALLFORWARD:"SF",3:"SF",PF:"PF",ALAPIVOT:"PF",POWERFORWARD:"PF",4:"PF",
    C:"C",PIVOT:"C",CENTER:"C",CENTRE:"C",5:"C"})[pos] || null;
}
const roleNames={PG:"Base",SG:"Escolta",SF:"Alero",PF:"Ala-pívot",C:"Pívot"};
const actions = {
  PTS_PER40:"Revisar la selección de tiros, cortes y finalizaciones según el rol; registrar puntos y eficiencia en las próximas actuaciones.",
  REB_PER40:"Revisar en vídeo el cierre de rebote, la anticipación y la ocupación de espacios; registrar rebotes ofensivos y defensivos.",
  AST_PER40:"Practicar lecturas de ventaja, pases y decisiones en situaciones de 2 contra 2 y 3 contra 3; seguir asistencias y pérdidas.",
  STL_PER40:"Revisar líneas de pase, anticipación y ayudas sin abandonar la asignación defensiva; valorar también las faltas.",
  BLK_PER40:"Revisar verticalidad, colocación y momento de la ayuda; observar protección del aro y faltas, no solo tapones.",
  TOV_PER40:"Identificar pérdidas por pase, bote o decisión en vídeo; practicar recepción y lectura bajo presión.",
  EFG_PCT:"Identificar zonas y tipos de tiro de mayor eficacia; practicar finalizaciones y tiros de calidad en situaciones reales.",
  TS_PCT:"Revisar la eficiencia de finalizaciones, triples y tiros libres; valorar el contexto y volumen de intentos.",
  THREE_PCT:"Revisar equilibrio, preparación y selección del triple; registrar aciertos e intentos, sin forzar volumen.",
  PIR_PER40:"Desglosar la valoración en acciones concretas con el entrenador; identificar cuál explica la diferencia.",
  EFF_PER40:"Revisar qué acciones concretas explican la valoración FIBA; priorizar decisiones y ejecución observables."
};
const metricRule=(metric,single)=>single?{...metric,minGames:1,minMinutes:metric.minMinutes?10:0,
  minAttempts:metric.minAttempts?3:0,minThreeAttempts:metric.minThreeAttempts?3:0}:metric;

/** Validate a future documented national/federation aggregate, never infer demographics. */
export function verifiedReportReference(reference, cohort, metricCode) {
  if(!reference || !cohort || !["NATIONAL","FEDERATION"].includes(reference.kind)) return null;
  const keys=["country","age","gender","competitionLevel","season","scope","calculationVersion"];
  if(reference.kind==="FEDERATION") keys.push("federation");
  if(keys.some(k=>!String(cohort[k]??"").trim()||reference[k]!==cohort[k])) return null;
  if(reference.metricCode!==metricCode || !Number.isInteger(reference.sampleSize)||reference.sampleSize<20 ||
    !Number.isFinite(reference.mean)||typeof reference.source!=="string"||!reference.source.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(reference.sourceDate??"")) return null;
  return {mean:round(reference.mean),sampleSize:reference.sampleSize,source:String(reference.source),sourceDate:String(reference.sourceDate)};
}

/** Only closed games and raw records; a single match is explicitly descriptive. */
export function buildPlayerReportIntelligence({player, games=[], stats=[], peerIds=[], peerAggregates=[], references=[], cohort=null}={}) {
  const playerId=id(player?.id);
  if(!playerId) throw Error("Jugador obligatorio.");
  const finalized=games.filter(isFinishedGame).filter(game=>game.capture_detail!=="RESULT_ONLY");
  const finalizedIds=new Set(finalized.map(g=>id(g.id)));
  const ids=new Set([playerId,...peerIds.map(id).filter(Boolean)]);
  const grouped=new Map([...ids].map(key=>[key,[]]));
  for(const row of stats) {
    const pid=id(row.player_id??row.playerId),gid=id(row.game_id??row.gameId);
    if(finalizedIds.has(gid)&&grouped.has(pid)) grouped.get(pid).push(row);
  }
  // Aggregate failures invalidate only their subject, not a valid colleague's report.
  const aggregate=rows=>{try{return aggregatePlayerStats(rows);}catch{return null;}};
  const subject=grouped.get(playerId).length?aggregate(grouped.get(playerId)):null;
  const others=[...grouped].filter(([key])=>key!==playerId).map(([,rows])=>aggregate(rows)).filter(Boolean);
  const single=finalized.length===1;
  const position=reportPosition(player.primary_position??player.primaryPosition??player.position);
  const secondaryRaw=player.secondary_positions??player.secondaryPositions;
  const secondary=(Array.isArray(secondaryRaw)?secondaryRaw:typeof secondaryRaw==="string"?secondaryRaw.split(/[,;/]/):[])
    .map(reportPosition).filter(p=>p&&p!==position);
  const priorities=new Set(roles[position]||[]);
  const secondaryNames=[...new Set(secondary)].map(p=>roleNames[p]);
  const metrics=BENCHMARK_METRICS.map(metric=>{
    const rule=metricRule(metric,single);
    const own=subject?.values?.[metric.code];
    const valid=subject&&eligible(rule,subject);
    const peers=others.filter(a=>eligible(rule,a)).map(a=>a.values[metric.code]);
    const summary=valid?summarizePeers(peers,own,metric.higher):null;
    const enough=!!summary;
    // Private callers receive a fixed-scope aggregate from the server, never
    // individual peer values. Require all aggregate fields to be valid.
    const reference=peerAggregates.find(r=>r.code===metric.code&&Number.isInteger(r.n)&&r.n>=MIN_REPORT_PEERS&&
      [r.mean,r.median,r.q25,r.q75].every(Number.isFinite)&&r.q25<=r.median&&r.median<=r.q75);
    const privateReady=Boolean(valid&&reference&&!enough);
    const ready=enough||privateReady;
    const avg=enough?summary.mean:privateReady?reference.mean:null,mid=enough?summary.median:privateReady?reference.median:null;
    const favorable=enough?summary.favorable:
      privateReady?((metric.higher?own>=reference.q75:own<=reference.q25)?0.75:(metric.higher?own<=reference.q25:own>=reference.q75)?0.25:0.5):null;
    const external=valid?["NATIONAL","FEDERATION"].map(kind=>verifiedReportReference(references.find(ref=>ref.kind===kind&&ref.metricCode===metric.code),cohort,metric.code)): [null,null];
    return {code:metric.code,label:metric.label,higher:metric.higher,priority:priorities.has(metric.code),
      value:round(own),eligible:Boolean(valid),mean:round(avg),median:round(mid),sampleSize:ready?(enough?peers.length:reference.n):null,
      difference:ready?round(own-avg):null,
      percentile:enough?summary.percentile:null,
      peerBand:privateReady?(own<reference.q25?"BELOW":own>reference.q75?"ABOVE":"CENTRAL"):null,
      interpretation:!ready?"insufficient":favorable>=.75&&own!==mid?"strength":favorable<=.25&&own!==mid?"opportunity":"similar",
      national:external[0],federation:external[1]};
  });
  const sortPriority=(a,b)=>Number(b.priority)-Number(a.priority);
  const strengths=metrics.filter(m=>m.interpretation==="strength").sort(sortPriority).slice(0,3).map(m=>({label:m.label,value:m.value,reference:m.mean}));
  const roleFocus={
    PG:"Como base, priorizar la creación de ventajas y gestión de la posesión.",
    SG:"Como escolta, observar la preparación del tiro y las decisiones tras recibir.",
    SF:"Como alero, observar cortes, ocupación de espacios y ayudas desde el lado débil.",
    PF:"Como ala-pívot, observar bloqueos, continuaciones, cierre de rebote y ayudas.",
    C:"Como pívot, observar posición interior, finalización, rebote y protección del aro."
  }[position]||null;
  const opportunities=metrics.filter(m=>m.interpretation==="opportunity").sort(sortPriority).slice(0,3).map(m=>({label:m.label,value:m.value,reference:m.mean,action:actions[m.code]}));
  // Self trend only with two comparable chronological blocks; omit undated games.
  const chron=[...finalized].filter(g=>/^\d{4}-\d{2}-\d{2}$/.test(gameDate(g))).sort((a,b)=>gameDate(a).localeCompare(gameDate(b))||id(a.id).localeCompare(id(b.id)));
  let trend=[];
  if(chron.length>=6&&subject){
    const first=new Set(chron.slice(0,Math.floor(chron.length/2)).map(g=>id(g.id)));
    const last=new Set(chron.slice(Math.floor(chron.length/2)).map(g=>id(g.id)));
    const ownRows=grouped.get(playerId);
    trend=buildSelfBenchmark({earlyStats:ownRows.filter(r=>first.has(id(r.game_id??r.gameId))),recentStats:ownRows.filter(r=>last.has(id(r.game_id??r.gameId)))})
      .filter(m=>m.change!==null).map(m=>({label:m.label,early:m.early,recent:m.recent,change:m.change}));
  }
  return {selectedGames:games.length,finalizedGames:finalized.length,single,position:roleNames[position]||null,secondaryPositions:secondaryNames,
    played:subject?.totals.games??null,minutes:round(subject?.totals.minutes),metrics,strengths,opportunities,trend,roleFocus};
}
