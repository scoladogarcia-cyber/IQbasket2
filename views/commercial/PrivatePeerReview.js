/** Private player/family benchmark: only own history and fixed anonymous aggregates. */
import {familyCopy,familyMetricExplanation} from "../../locales/familyDashboardV103.js";
import {renderPeerDecision} from "./DecisionDashboardV101View.js";
import {loadPrivatePeerBenchmark} from "../../services/commercial/PrivatePeerBenchmarkService.js";
import {buildPlayerReportIntelligence} from "../../domain/stats/PlayerReportIntelligence.js";
import {renderPlayerReportIntelligence} from "../reports/PlayerReportIntelligence.js";
import {escape as esc,intelligenceStyles,copyFor} from "../player360/PlayerIntelligenceRenderer.js";
import {BENCHMARK_METRICS} from "../../domain/stats/BenchmarkEngine.js";
const id=v=>String(v??"");
/** Use only the subject's authorized rows from one team-season or one game. */
export function projectPrivateReview(player,history,scope,gameId,peers=[]){
 const games=history.games.filter(g=>id(g.team_season_id)===id(scope)&&(!gameId||id(g.game_id)===id(gameId)));
 const pid=id(player.id??player.player_id);
 return buildPlayerReportIntelligence({player:{...player,id:pid},games:games.map(g=>({id:g.game_id,date:g.date,play_state:"FINISHED"})),
   stats:games.map(g=>({...g,player_id:pid})),peerAggregates:peers});
}
export function mountPrivatePeerReview(root,{client,history,player,mode,seasonId="",teamSeasonId="",locale="es",auth=null,family=false}={}){
 if(!root||!player||history?.allowed!==true)return;
 const allowed=history.seasons.filter(s=>s.game_access===true&&(!seasonId||id(s.season_id)===id(seasonId))&&(!teamSeasonId||id(s.team_season_id)===id(teamSeasonId))&&history.games.some(g=>id(g.team_season_id)===id(s.team_season_id)));
 if(!allowed.length){root.textContent="No hay partidos individuales autorizados en la selección.";return;}
 // The individual dashboard already has a server-authorized subject history.
 // Printing uses the same report RBAC; only actual self/family roles use this entry.
 const actualPrivate=["JUGADOR","FAMILIA_TUTOR"].includes(auth?.getAuthenticatedRole?.());
 const copy=copyFor(locale),option=(v,l)=>`<option value="${esc(v)}">${esc(l)}</option>`;
 root.innerHTML=intelligenceStyles+`<section class="iq-intel iq-intel-card" style="min-width:0;grid-template-columns:minmax(0,1fr);box-sizing:border-box;width:100%;overflow-x:clip;overflow-wrap:anywhere;contain:inline-size"><h2>Comparativa con compañeros</h2><p>El equipo solo se representa por medias y cuartiles anónimos. Selecciona una temporada de equipo o un partido. No se muestran nombres, dorsales ni valores individuales.</p>
 <form style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px">
 <label>Equipo y temporada<select name="context">${allowed.map(s=>option(s.team_season_id,s.team_name+" · "+s.season_name)).join("")}</select></label>
 <label>Partido<select name="game"></select></label><label>Indicador<select name="metric">${BENCHMARK_METRICS.map(m=>option(m.code,copy[m.code])).join("")}</select></label>
 </form>${actualPrivate?'<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end;min-width:0"><label>Formato de scouting<select data-scout-format><option value="scouting">Ejecutivo</option><option value="scouting-detailed">Ampliado</option></select></label><button type="button" data-private-scout style="white-space:normal;overflow-wrap:anywhere;box-sizing:border-box">Informe profesional de scouting</button></div><p data-private-scout-status role="status"></p><div data-private-scout-view></div>':""}<div data-private-peer-result aria-live="polite"></div></section>`;
 const form=root.querySelector("form"),out=root.querySelector("[data-private-peer-result]");
 let seq=0,report=null,peers=[];
 const paint=()=>{
   if(!report||!out.isConnected)return;
   const m=report.metrics.find(m=>m.code===form.elements.metric.value),p=peers.find(x=>x.code===m?.code);
   const fmt=v=>Number.isFinite(v)?new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(v):"N/D";
   let visual="";
   if(m?.eligible&&p){
    const lo=Math.min(0,m.value,p.q25,p.mean),hi=Math.max(1,m.value,p.q75,p.mean),x=v=>100*(v-lo)/(hi-lo);
    visual=`<div aria-label="Rango intercuartílico anónimo y posición del jugador" role="img" style="position:relative;height:28px;background:#eef3f8;border-radius:8px;margin:12px 0"><div style="position:absolute;left:${x(p.q25)}%;width:${x(p.q75)-x(p.q25)}%;top:7px;height:14px;background:#bfd3e9;border-radius:4px"></div><i style="position:absolute;left:${x(p.median)}%;top:3px;height:22px;border-left:2px dashed #64748b"></i><i style="position:absolute;left:clamp(7px,${x(m.value)}%,calc(100% - 7px));transform:translateX(-50%);top:7px;width:14px;height:14px;border:2px solid white;border-radius:50%;background:#c36b12"></i></div><p>Jugador: <strong>${fmt(m.value)}</strong> · media: ${fmt(p.mean)} · mediana: ${fmt(p.median)} · rango central: ${fmt(p.q25)}–${fmt(p.q75)} · n=${p.n}</p>`;
   }else visual=`<p>Valor propio: ${fmt(m?.value)} · referencia no disponible para esta muestra.</p>`;
   out.innerHTML=`<article class="iq-intel-card"><h3>${esc(copy[m?.code]||"Indicador")}</h3>${family?`<p>${esc(familyMetricExplanation(m?.code,locale))}</p><p>${esc(familyCopy(locale).peerMethod)}</p>`:""}${visual}</article>`+renderPeerDecision(report,locale,copy)+renderPlayerReportIntelligence(report,{includeTrend:!family});
 };
 const load=async()=>{
  root.querySelector("[data-private-scout-view]")?.replaceChildren();
  const status=root.querySelector("[data-private-scout-status]");if(status)status.textContent="";
  const token=++seq,scope=form.elements.context.value,gameId=form.elements.game.value||null;
  report=null;peers=[];out.textContent="Consultando agregados anónimos…";
  try{const rows=await loadPrivatePeerBenchmark(client,{playerId:player.id??player.player_id,mode,teamSeasonId:scope,gameId});
    if(token!==seq||!out.isConnected)return;peers=rows;
  }catch{if(token!==seq||!out.isConnected)return;}
  if(token!==seq||!out.isConnected)return;
  report=projectPrivateReview(player,history,scope,gameId,peers);paint();
 };
 const changeContext=()=>{
  const games=history.games.filter(g=>id(g.team_season_id)===form.elements.context.value);
  form.elements.game.innerHTML=option("","Temporada del equipo completa")+games.map((g,i)=>option(g.game_id,g.date+" · Partido "+(i+1))).join("");
  void load();
 };
 const scout=root.querySelector("[data-private-scout]");
 if(scout)scout.addEventListener("click",async()=>{
   const token=seq,scope=form.elements.context.value,gameId=form.elements.game.value||null;
   const status=root.querySelector("[data-private-scout-status]"),holder=root.querySelector("[data-private-scout-view]");
   const detail=root.querySelector("[data-scout-format]").value==="scouting-detailed";
   const pid=id(player.id??player.player_id),subject={playerId:pid,playerTeamId:player.team_id??player.teamId??null};
   const current=()=>root.isConnected&&token===seq&&scope===form.elements.context.value&&gameId===(form.elements.game.value||null);
   scout.disabled=true;status.textContent="Preparando informe de scouting…";holder.replaceChildren();
   try{
    const [{ReportAccessPolicy,ReportType},{Permission},{IndividualProgressService},{reportReadDeadline},{buildScoutingReport},{renderScoutingReport},{showPreparedReport},{safeScoutingPhoto,loadScoutingPlayerProfile}]=await Promise.all([
      import("../../security/ReportAccessPolicy.js"),import("../../security/permissions.js"),
      import("../../services/commercial/IndividualProgressService.js"),import("../../services/reports/ReportReadDeadline.js"),
      import("../../domain/stats/ScoutingReport.js"),import("../reports/ScoutingReportRenderer.js"),
      import("../reports/PreparedReportPreview.js"),import("../../services/reports/ScoutingReportService.js")
    ]);
    const policy=new ReportAccessPolicy(auth);
    // The subject-only report permission cannot authorize team boxscores.
    // The fresh V94 history validates the exact selected team-season on server.
    const canView=()=>current()&&policy.canView(ReportType.PLAYER_STATS,subject)&&auth.canPreview?.(Permission.GENERATE_REPORT,subject)===true&&auth.canPreview?.(Permission.VIEW_PLAYER_STATS,subject)===true;
    const canExport=()=>canView()&&policy.canExport(ReportType.PLAYER_STATS,subject)&&auth.canPreview?.(Permission.EXPORT_REPORT,subject)===true;
    if(!canView())throw Error("No tienes permiso para consultar informes individuales.");
    const fresh=await reportReadDeadline(()=>new IndividualProgressService(client).load(pid,mode),12000);
    const context=fresh.seasons.find(s=>id(s.team_season_id)===scope&&s.game_access===true);
    if(!context||!canView())throw Error("El historial seleccionado ya no está autorizado.");
    const rows=fresh.games.filter(g=>id(g.team_season_id)===scope&&(!gameId||id(g.game_id)===gameId));
    if(!rows.length)throw Error("No hay actas individuales en la selección.");
    let aggregates=[];try{aggregates=await loadPrivatePeerBenchmark(client,{playerId:pid,mode,teamSeasonId:scope,gameId});}catch{}
    if(!canView())throw Error("La selección o los permisos han cambiado.");
    const profile=await loadScoutingPlayerProfile(client,player,canView);
    if(!canView())throw Error("La selección o los permisos han cambiado.");
    const intel=projectPrivateReview(profile,fresh,scope,gameId,aggregates);
    const includeHistory=policy.canView(ReportType.PLAYER_EVOLUTION,subject)&&(!canExport()||policy.canExport(ReportType.PLAYER_EVOLUTION,subject));
    const r=buildScoutingReport({player:{...profile,id:pid},games:rows.map(g=>({id:g.game_id,date:g.date,play_state:"FINISHED"})),
      stats:rows.map(r=>({...r,player_id:pid})),intelligence:intel,history:includeHistory?fresh:null,
      teamName:context.team_name,seasonName:context.season_name,photo:safeScoutingPhoto(profile,client)});
    const html=renderScoutingReport(r,{detailed:detail});
    if(canExport()){
      showPreparedReport({title:"IQBasket_Scouting",html,host:scout,authorize:()=>canExport()&&(!includeHistory||policy.canExport(ReportType.PLAYER_EVOLUTION,subject))?policy.authorizeExport(ReportType.PLAYER_STATS,subject):null});
      status.textContent="Informe preparado. Pulsa Abrir PDF / imprimir para guardarlo.";
    }else{
      holder.innerHTML=html;status.textContent="Informe en pantalla. El perfil actual no tiene permiso de exportación.";
    }
   }catch(error){if(current())status.textContent=error.message||"No se pudo preparar el informe.";}
   finally{if(scout.isConnected)scout.disabled=false;}
 });
 form.addEventListener("submit",e=>e.preventDefault());form.elements.context.addEventListener("change",changeContext);
 form.elements.game.addEventListener("change",()=>void load());form.elements.metric.addEventListener("change",paint);
 changeContext();
}
