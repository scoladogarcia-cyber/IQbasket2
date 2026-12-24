/** Visible on General/Teams/Coach: existing licensed benchmark plus individual
 * report analysis, without navigating through several nested menus. */
import {BenchmarkService,canViewTeamBenchmark} from "../../services/player360/BenchmarkService.js";
import {aggregatePlayerStats,BENCHMARK_METRICS,eligible,summarizePeers} from "../../domain/stats/BenchmarkEngine.js";
import {buildPlayerReportIntelligence} from "../../domain/stats/PlayerReportIntelligence.js";
import {renderPeerDecision} from "./DecisionDashboardV101View.js";
import {renderDistribution,copyFor,escape as esc,intelligenceStyles} from "../player360/PlayerIntelligenceRenderer.js";
import {renderPlayerReportIntelligence} from "../reports/PlayerReportIntelligence.js";
import {I18n} from "../../services/I18nService.js";
import {reportReadDeadline} from "../../services/reports/ReportReadDeadline.js";
const id=v=>String(v??"");
export function projectDashboardReview(snapshot,gameId="all"){
 const games=gameId==="all"?snapshot.games:snapshot.games.filter(g=>id(g.id)===id(gameId));
 if(!games.length||gameId!=="all"&&games.length!==1)throw Error("No hay partidos cerrados en esta selección.");
 const gameIds=new Set(games.map(g=>id(g.id))),rows=snapshot.rows.filter(r=>gameIds.has(id(r.game_id??r.gameId)));
 const player=snapshot.player,peerIds=[...new Set(snapshot.players.filter(p=>id(p.id)!==id(player.id)).map(p=>id(p.id)))];
 const intelligence=buildPlayerReportIntelligence({player,games,stats:rows,peerIds});
 const aggregates=new Map(snapshot.players.map(p=>{
   try{return [id(p.id),aggregatePlayerStats(rows.filter(r=>id(r.player_id??r.playerId)===id(p.id)))];}
   catch{return [id(p.id),null];}
 }));
 const own=aggregates.get(id(player.id));
 const plots=BENCHMARK_METRICS.map(m=>{
   const rule=games.length===1?{...m,minGames:1,minMinutes:m.minMinutes?10:0,minAttempts:m.minAttempts?3:0,minThreeAttempts:m.minThreeAttempts?3:0}:m;
   const values=peerIds.map(pid=>aggregates.get(pid)).filter(a=>a&&eligible(rule,a)).map(a=>a.values[m.code]).sort((a,b)=>a-b);
   const target=own?.values[m.code]??null;
   const summary=own&&eligible(rule,own)?summarizePeers(values,target,m.higher):null;
   return {...m,status:summary?"READY":"SMALL_TEAM_SAMPLE",value:target,targetRaw:target,distribution:summary?values:[],median:summary?.median??null,mean:summary?.mean??null,sampleSize:summary?.sampleSize??0,percentile:summary?.percentile??null};
 });
 return {intelligence,plots};
}
export function mountDashboardPlayerReview(root,{auth,client,teamId,teamSeasonId,players=[],team={},initialPlayerId=""}={}){
 if(!root)return;
 const candidates=players.filter(p=>canViewTeamBenchmark(auth,{teamId,teamSeasonId,playerId:p.id,playerTeamId:teamId}));
 if(!candidates.length){root.textContent="Comparativa individual no disponible: no hay jugadores autorizados en la temporada activa.";return;}
 const locale=I18n.getLocale?.()||"es",copy=copyFor(locale);
 const service=new BenchmarkService(client,auth);
 const selected=candidates.some(p=>id(p.id)===id(initialPlayerId))?id(initialPlayerId):id(candidates[0].id);
 const option=(value,label)=>`<option value="${esc(value)}">${esc(label)}</option>`;
 root.innerHTML=intelligenceStyles+`<section class="iq-intel iq-intel-card" style="min-width:0;margin:12px 0"><h2 style="margin:0">Rendimiento individual · análisis y comparativa</h2>
 <form style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px;align-items:end">
 <label>Jugador<select name="player">${candidates.map(p=>option(p.id,[p.first_name??p.firstName,p.last_name??p.lastName].filter(Boolean).join(" ")||p.name||"Jugador")).join("")}</select></label>
 <label>Periodo<select name="game"><option value="all">Temporada activa</option></select></label>
 <label>Indicador<select name="metric">${BENCHMARK_METRICS.map(m=>option(m.code,copy[m.code])).join("")}</select></label>
 </form><div data-dashboard-review-content aria-live="polite"></div></section>`;
 const form=root.querySelector("form"),out=root.querySelector("[data-dashboard-review-content]");
 form.elements.player.value=selected;
 let snapshot=null,seq=0;
 const paint=()=>{
   if(!snapshot||!out.isConnected)return;
   try{
    const projected=projectDashboardReview(snapshot,form.elements.game.value);
    const metric=projected.plots.find(m=>m.code===form.elements.metric.value)||projected.plots[0];
    const value=Number.isFinite(metric.value)?new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(metric.value):"N/D";
    out.innerHTML=`<article class="iq-intel-card"><div class="iq-intel-row"><strong>${esc(copy[metric.code])}</strong><strong class="iq-intel-value">${esc(value)}</strong></div><p>Jugador resaltado en naranja · compañeros sin identificar · mediana discontinua.</p>${metric.status==="READY"?renderDistribution(metric,locale):'<p>Se necesitan al menos cinco compañeros con datos suficientes para esta comparación.</p>'}<p>${Number.isFinite(metric.percentile)?"Percentil respecto a compañeros: P"+metric.percentile:"Referencia insuficiente para esta métrica."}</p></article>`+
      renderPeerDecision(projected.intelligence,locale,copy)+renderPlayerReportIntelligence(projected.intelligence)+`<p><a href="#/player/${encodeURIComponent(id(snapshot.player.id))}">Abrir ficha del jugador</a> · <a href="#/reports">Abrir informes</a></p>`;
   }catch(error){out.textContent=error.message||"Datos insuficientes para la selección.";}
 };
 const load=async()=>{
  const token=++seq,pid=form.elements.player.value;
  snapshot=null;form.elements.game.innerHTML=option("all","Temporada activa");out.textContent="Recuperando actas y comparativa…";
  try{
   const next=await reportReadDeadline(()=>service.load({teamId,teamSeasonId,playerId:pid,players:candidates,team}),25000);
   if(token!==seq||!out.isConnected)return;
   snapshot=next;
   form.elements.game.innerHTML=option("all","Temporada activa")+next.games.map(g=>option(g.id,(g.date??g.game_date??"")+" · "+(g.opponent??g.opponent_name??"Partido"))).join("");
   paint();
  }catch(error){if(token===seq&&out.isConnected)out.textContent=error.message==="BENCHMARK_LICENSE"?"La comparativa requiere la licencia de benchmarking del equipo.": "No se pudo recuperar el análisis. Cambia de jugador o vuelve a abrir el dashboard para reintentar.";}
 };
 form.addEventListener("submit",e=>e.preventDefault());
 form.elements.player.addEventListener("change",()=>void load());form.elements.game.addEventListener("change",paint);form.elements.metric.addEventListener("change",paint);
 void load();
}
