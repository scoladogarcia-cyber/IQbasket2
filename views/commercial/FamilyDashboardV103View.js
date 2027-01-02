/** Family UX and report. Rendering consumes a read-only evidence model.
 * No external AI calls or identifiable peer data. */
import {renderPersonalMatchIntelligence} from "./MatchIntelligenceV104View.js";
import {familyDashboardModel} from "../../domain/commercial/FamilyDashboardV103.js";
import {familyCopy,familyMetricExplanation,familyAction} from "../../locales/familyDashboardV103.js";
import {INDIVIDUAL_PROGRESS_LOCALES} from "../../locales/individualProgressV94.js";
import {copyFor,escape as esc} from "../player360/PlayerIntelligenceRenderer.js";
import {renderIndividualDecision,renderPeerDecision} from "./DecisionDashboardV101View.js";
import {mountPrivatePeerReview,projectPrivateReview} from "./PrivatePeerReview.js";
import {safeScoutingPhoto} from "../../services/reports/ScoutingReportService.js";
import {ReportAccessPolicy,ReportType} from "../../security/ReportAccessPolicy.js";
import {Permission} from "../../security/permissions.js";
import {IndividualProgressService} from "../../services/commercial/IndividualProgressService.js";
import {reportReadDeadline,boundedReportQuery} from "../../services/reports/ReportReadDeadline.js";
import {loadPrivatePeerBenchmark} from "../../services/commercial/PrivatePeerBenchmarkService.js";
import {showPreparedReport} from "../reports/PreparedReportPreview.js";

export const familyStyles=`<style>
.iq-family103{color:#172438;display:grid;gap:14px;min-width:0;max-width:100%;overflow-wrap:anywhere;line-height:1.45;container-type:inline-size}
.iq-family103 *, .iq-family-screen *{box-sizing:border-box;min-width:0}
.iq-family103 h2,.iq-family103 h3,.iq-family103 p,.iq-family-screen h2,.iq-family-screen p{margin:0}
.iq-family103 h2{font-size:clamp(19px,4vw,25px);line-height:1.2}
.iq-family103 h3{font-size:15px}.iq-family103 p,.iq-family103 small{font-size:13px;line-height:1.5}
.iq-f103-hero{background:linear-gradient(135deg,#10234c,#314a81);color:#fff;border-radius:20px;padding:clamp(15px,3vw,26px);display:grid;gap:16px}
.iq-f103-identity{display:flex;align-items:center;gap:14px}.iq-f103-avatar{width:74px;height:74px;border-radius:50%;background:#ffffff24;display:grid;place-items:center;flex:0 0 74px;font-size:26px;font-weight:800;overflow:hidden;border:2px solid #ffffff66}.iq-f103-avatar img{width:100%;height:100%;object-fit:cover}.iq-f103-identity h2{color:#fff}.iq-f103-identity p{color:#dbe8ff}
.iq-f103-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.iq-f103-kpi{background:#ffffff14;border:1px solid #ffffff30;border-radius:12px;padding:11px;display:grid;gap:5px;align-content:start}.iq-f103-kpi strong{font-size:clamp(22px,6vw,32px);line-height:1.1;color:#fff;font-variant-numeric:tabular-nums}.iq-f103-kpi small{color:#e5edfc}.iq-f103-kpi label{font-size:12px;font-weight:700;color:#e5edfc}.iq-f103-ring{width:56px;height:56px;display:block;flex-shrink:0}.iq-f103-attendance{display:flex;align-items:center;gap:8px}
.iq-f103-card{background:#fff;border:1px solid #d5deeb;border-radius:16px;padding:clamp(12px,3vw,20px);display:grid;gap:10px;color:#172438}.iq-f103-guide-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,235px),1fr));gap:10px}.iq-f103-observation{border-left:4px solid #0f766e;background:#f0fdfa;border-radius:8px;padding:11px;display:grid;gap:6px}.iq-f103-observation.review{border-color:#b45309;background:#fff7ed}.iq-f103-observation strong{font-size:15px}.iq-f103-action{background:#eef2ff;border-radius:10px;padding:12px;border-left:4px solid #4256a6;display:grid;gap:4px}
.iq-f103-nav{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:8px}.iq-family103 button,.iq-family-screen button[data-family-close]{min-height:44px;text-align:left;padding:12px 14px;border:1px solid #b7c5d9;border-radius:10px;background:#fff;color:#203e73;font:inherit;font-weight:750;cursor:pointer;white-space:normal;overflow-wrap:anywhere}.iq-family103 button[data-family-export]{background:#203e73;color:#fff}.iq-family103 button:disabled{opacity:.55;cursor:not-allowed}.iq-family103 button:focus-visible,.iq-family-screen button:focus-visible{outline:3px solid #0d9488;outline-offset:2px}
.iq-family-screen{position:fixed;inset:0;width:min(960px,100%);height:100vh;height:100dvh;max-width:100%;max-height:100%;padding:0;margin:auto;border:0;border-radius:0;background:#f4f7fb;color:#172438;overflow:auto;overscroll-behavior:contain}.iq-family-screen::backdrop{background:#17243888}.iq-family-screen:not([open]){display:none}.iq-f103-screen-header{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #cbd5e1;padding:12px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.iq-f103-screen-header h2{font-size:18px;flex:1 1 180px}.iq-f103-screen-body{padding:12px;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;min-width:0;width:100%;max-width:100%;overflow-wrap:anywhere;contain:inline-size}.iq-f103-screen-body>*{min-width:0;max-width:100%}
.iq-family-screen .iq-pd-card,.iq-family-screen .iq-intel-card{width:100%;min-width:0;max-width:100%;grid-template-columns:minmax(0,1fr);overflow-wrap:anywhere}
.iq-family-screen .iq-progress-table,.iq-family-screen .iq-intel-table,.iq-family-screen .iq-ri-scroll{width:100%;max-width:100%;min-width:0;overflow-x:auto;contain:inline-size}
.iq-family-screen .progress-controls label,.iq-family-screen .v95-local-assistant form,.iq-family-screen .v95-local-assistant label{min-width:0;max-width:100%;width:100%;display:grid;gap:4px}
.iq-family-screen select,.iq-family-screen input,.iq-family-screen button{max-width:100%;min-width:0;white-space:normal;overflow-wrap:anywhere}
.iq-family-screen .v95-quick-actions{display:flex;flex-wrap:wrap;gap:6px;max-width:100%}.iq-family-screen .iq-pd-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.iq-family-screen .iq-pd-kpi{min-width:0;max-width:100%;overflow-wrap:anywhere}
.iq-family-screen .iq-pd-card details,.iq-family-screen details.iq-pd-card{min-width:0;max-width:100%;contain:inline-size}
.iq-f103-halves{display:grid;gap:10px}.iq-f103-half-row{display:grid;gap:4px;padding-bottom:9px;border-bottom:1px solid #d5deeb}.iq-f103-half-values{display:grid;grid-template-columns:1fr 1fr;gap:9px}.iq-f103-bar{height:8px;background:#e2e8f0;border-radius:6px;overflow:hidden}.iq-f103-bar i{display:block;height:100%;background:#64748b;border-radius:6px}.iq-f103-bar.recent i{background:#0f766e}.iq-f103-delta{font-weight:750;color:#334155}.iq-f103-table{overflow:auto;max-width:100%;contain:inline-size}.iq-f103-table table{border-collapse:collapse;width:100%;font-size:12px;text-align:right}.iq-f103-table th,.iq-f103-table td{border-bottom:1px solid #d5deeb;padding:6px;white-space:nowrap}.iq-f103-table th:first-child,.iq-f103-table td:first-child{text-align:left}
@container (min-width:620px){.iq-f103-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
@media print{.iq-family103{display:block;container-type:normal}.iq-family103>*{margin-bottom:10px}.iq-f103-card,.iq-f103-hero,.iq-f103-half-row{break-inside:avoid}.iq-f103-kpis{grid-template-columns:repeat(4,minmax(0,1fr))}.iq-f103-table{overflow:visible;contain:none}.iq-f103-table table{font-size:9px}.iq-family103 h2,.iq-family103 h3{break-after:avoid}.iq-f103-nav{display:none}.iq-f103-hero{print-color-adjust:exact;-webkit-print-color-adjust:exact}}
</style>`;
const f=(locale,v)=>Number.isFinite(v)?new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(v):"N/D";
const name=p=>[p?.first_name??p?.firstName,p?.last_name??p?.lastName].filter(Boolean).join(" ")||p?.name||"";
const title=(c,k)=>c[k==="minutes"?"minutesMetric":k==="pir"?"pirMetric":k]||k;
const initials=p=>name(p).split(/\s+/).slice(0,2).map(s=>s[0]).join("").toUpperCase();
const photoContent=(p,photo,c)=>photo?`<img alt="${esc(name(p))}" src="${esc(photo)}">`:`<span aria-label="${esc(c.noPhoto)}">${esc(initials(p)||"•")}</span>`;
const kpi=(label,value,extra="")=>`<div class="iq-f103-kpi"><label>${esc(label)}</label><strong>${esc(value)}</strong>${extra}</div>`;
const hint=text=>`<small>${esc(text)}</small>`;
const pctRing=(n)=>Number.isFinite(n)&&n>=0&&n<=100?`<svg class="iq-f103-ring" viewBox="0 0 42 42" aria-hidden="true"><circle cx="21" cy="21" r="17" stroke="#ffffff30" stroke-width="4" fill="none"/><circle cx="21" cy="21" r="17" stroke="#5eead4" stroke-width="4" fill="none" pathLength="100" stroke-dasharray="${n} 100" transform="rotate(-90 21 21)" stroke-linecap="round"/></svg>`:"";
export function renderFamilyHero(model,player,locale,photo=""){
 const c=familyCopy(locale),a=model.progress,fmt=v=>f(locale,v);
 const teams=a.selected.flatMap(s=>s.teams).filter((v,i,x)=>x.indexOf(v)===i);
 // Show played team rather than unrelated roster contexts when unambiguous.
 const context=model.scope?`${model.scope.team_name} · ${model.scope.season_name}`:teams.join(" · ");
 return `<section class="iq-f103-hero"><div class="iq-f103-identity"><div class="iq-f103-avatar" data-family-avatar>${photoContent(player,photo,c)}</div><div><h2>${esc(name(player)||c.title)}</h2><p>${esc(context)}</p></div></div><div class="iq-f103-kpis">${kpi(c.games,fmt(a.games))}${kpi(c.minutes,fmt(a.totals.minutes))}${kpi(c.pir,fmt(a.averages.pir),hint(c.pirHint))}${kpi(c.rate,fmt(model.aggregate.values.PIR_PER40),hint(c.rateHint))}</div><div class="iq-f103-attendance">${pctRing(a.attendance)}<div><strong>${esc(c.attendance)}: ${fmt(a.attendance)}${a.attendance===null?"":"%"}</strong><p>${esc(c.attendanceHint)} · ${esc((INDIVIDUAL_PROGRESS_LOCALES[locale]||INDIVIDUAL_PROGRESS_LOCALES.es).sessions)}: ${fmt(a.sessions)}</p></div></div></section>`;
}
export function renderFamilyGuide(model,locale){
 const c=familyCopy(locale),fmt=v=>f(locale,v);
 const list=(items,review)=>items.length?items.map(r=>`<div class="iq-f103-observation ${review?"review":""}"><strong>${esc(title(c,r.key))} · ${r.change>0?"+":""}${fmt(r.change)}</strong><small>${fmt(r.before)} → ${fmt(r.after)} · ${esc(c.perGame)}</small><p>${esc(familyMetricExplanation(r.key,locale))}</p><p>${esc(familyAction(r.key,locale))}</p></div>`).join(""):`<p>${esc(!model.decision.trend.length?c.noTrend:review?c.noOpportunity:c.noStrength)}</p>`;
 return `<section class="iq-f103-card"><h2>${esc(c.guide)}</h2><p>${esc(c.guideIntro)}</p><div class="iq-f103-guide-grid"><div><h3>${esc(c.strengths)}</h3>${list(model.strengths,false)}</div><div><h3>${esc(c.opportunities)}</h3>${list(model.opportunities,true)}</div></div><div class="iq-f103-action"><h3>${esc(c.actionTitle)}</h3><p>${esc(c.action)}</p></div><small>${esc(model.decision.trend.length?c.caveat:model.contextCount>1?c.chooseTeam:c.noTrend)}</small></section>`;
}
export function renderFamilyHalves(model,locale){
 const c=familyCopy(locale),labels=copyFor(locale),fmt=v=>f(locale,v);
 if(!model.halves.length)return `<div class="iq-f103-card"><p>${esc(model.contextCount>1?c.chooseTeam:c.halvesMissing)}</p></div>`;
 const rows=model.halves.map(m=>{
  const max=Math.max(1,Math.abs(m.early||0),Math.abs(m.recent||0));
  const bar=(n,recent)=>n>=0&&Number.isFinite(n)?`<div class="iq-f103-bar ${recent?"recent":""}" aria-hidden="true"><i style="width:${100*n/max}%"></i></div>`:"";
  return `<article class="iq-f103-half-row"><strong>${esc(labels[m.code]||m.label)}</strong><div class="iq-f103-half-values"><div>${esc(c.first)}: <b>${fmt(m.early)}</b>${bar(m.early,false)}</div><div>${esc(c.second)}: <b>${fmt(m.recent)}</b>${bar(m.recent,true)}</div></div><span class="iq-f103-delta">${esc(c.change)}: ${m.change>0?"+":""}${fmt(m.change)}</span><small>${esc(familyMetricExplanation(m.code,locale))}</small></article>`;
 }).join("");
 return `<div class="iq-f103-card"><p>${esc(c.halvesIntro)}</p><p><strong>${esc(c.first)}: ${model.firstCount} · ${esc(c.second)}: ${model.secondCount}</strong></p><div class="iq-f103-halves">${rows}</div></div>`;
}
export function renderFamilyNav(locale,canExport=true){
 const c=familyCopy(locale);
 return `<section class="iq-family103"><div class="iq-f103-nav"><button type="button" data-family-open="peer">${esc(c.peer)} →</button><button type="button" data-family-open="halves">${esc(c.halves)} →</button><button type="button" data-family-open="details">${esc(c.details)} →</button>${canExport?`<button type="button" data-family-export>${esc(c.pdf)}</button>`:""}</div><p data-family-report-status role="status"></p></section>`;
}
export function familyScreen(key,heading,content,locale){
 return `<dialog class="iq-family-screen" data-family-screen="${key}" aria-label="${esc(heading)}"><header class="iq-f103-screen-header"><button type="button" data-family-close>← ${esc(familyCopy(locale).back)}</button><h2>${esc(heading)}</h2></header><div class="iq-f103-screen-body">${content}</div></dialog>`;
}
export function familyReportPermission(auth,player){
 const policy=new ReportAccessPolicy(auth),subject={playerId:String(player?.id??player?.player_id??""),playerTeamId:player?.team_id??player?.teamId??null};
 const allowed=()=>Boolean(subject.playerId&&policy.canExport(ReportType.PLAYER_STATS,subject)&&policy.canExport(ReportType.PLAYER_EVOLUTION,subject)&&auth?.canPreview?.(Permission.GENERATE_REPORT,subject)===true&&auth?.canPreview?.(Permission.EXPORT_REPORT,subject)===true&&auth?.canPreview?.(Permission.VIEW_PLAYER_STATS,subject)===true);
 return {allowed,authorize:()=>allowed()?policy.authorizeExport(ReportType.PLAYER_STATS,subject):null};
}
export function renderFamilyReport(model,player,locale,selection={},photo="",peer=null,matchIntel=""){
 const c=familyCopy(locale),fmt=v=>f(locale,v),a=model.progress;
 const keys=["minutes","points","rebounds","assists","pir","efficiency","steals","blocks","blocksReceived","turnovers"];
 const metricLabels={...(INDIVIDUAL_PROGRESS_LOCALES[locale]||INDIVIDUAL_PROGRESS_LOCALES.es),minutes:c.minutesMetric,points:c.points,rebounds:c.rebounds,assists:c.assists,pir:c.pirMetric,efficiency:"FIBA (EFF)"};
 const heads=[c.date,...keys.map(k=>metricLabels[k]||k)];
 const table=`<div class="iq-f103-table"><table><thead><tr>${heads.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${a.rows.map(r=>`<tr><th scope="row">${esc(r.date)}</th>${keys.map(k=>`<td>${fmt(r[k])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
 return familyStyles+`<main class="iq-family103"><h1>${esc(c.report)}</h1><p>${esc(c.filters)}: ${esc(selection.from||"…")} – ${esc(selection.to||"…")} · ${esc(a.selected.map(s=>s.name).join(" / "))}</p>${renderFamilyHero(model,player,locale,photo)}${renderIndividualDecision(a,locale,{field:"pir",family:{copy:c,explain:key=>familyMetricExplanation(key,locale)}})}${renderFamilyGuide(model,locale)}${matchIntel}<h2>${esc(c.halves)}</h2>${renderFamilyHalves(model,locale)}<h2>${esc(c.peer)}</h2>${peer?renderPeerDecision(peer,locale,copyFor(locale)):`<p>${esc(c.noExportPeer)}</p>`}<p>${esc(c.peerMethod)}</p><h2>${esc(c.data)}</h2>${table}</main>`;
}
/** Only fetch the own profile photo when missing; RLS protects the exact row. */
async function familyPhoto(client,player,current){
 const direct=safeScoutingPhoto(player,client);if(direct||!client?.from||!current())return direct;
 const pid=String(player?.id??player?.player_id??"");
 if(!pid)return "";
 try{const {data,error}=await boundedReportQuery(client.from("players").select("id,photo_url").eq("id",pid).maybeSingle(),4000);
  return !error&&String(data?.id)===pid&&current()?safeScoutingPhoto(data,client):"";
 }catch{return "";}
}
/** Opens independent full-screen dialogs, not expanded cards on the dashboard.
 * Lazy comparison request, scoped PDF re-read and export authorization. */
export function bindFamilyDashboard(root,{history,player,client,auth,locale,selection,model,openDetails=false}){
 const c=familyCopy(locale),anchor=root.querySelector("[data-family-avatar]"),current=()=>anchor?.isConnected===true;
 let peerMounted=false,photo=safeScoutingPhoto(player,client);
 const photoTask=familyPhoto(client,player,current).then(src=>{if(current()&&src){photo=src;anchor.innerHTML=photoContent(player,src,c);anchor.querySelector("img")?.addEventListener("error",()=>{if(current())anchor.innerHTML=photoContent(player,"",c);});}return src;});
 const open=key=>{
  const d=root.querySelector(`[data-family-screen="${key}"]`);if(!d)return;
  if(!d.open&&typeof d.showModal==="function")d.showModal();
  if(!d.open)d.setAttribute("open","");
  if(key==="peer"&&!peerMounted&&client&&player){
   peerMounted=true;
   mountPrivatePeerReview(d.querySelector("[data-private-peer-review]"),{client,history,player,mode:"FAMILIES",seasonId:selection.seasonId,teamSeasonId:selection.teamSeasonId,locale,auth,family:{copy:c,explain:key=>familyMetricExplanation(key,locale)}});
  }
 };
 root.querySelectorAll("[data-family-open]").forEach(b=>b.addEventListener("click",()=>open(b.dataset.familyOpen)));
 root.querySelectorAll("[data-family-screen]").forEach(d=>{
  d.querySelector("[data-family-close]")?.addEventListener("click",()=>typeof d.close==="function"?d.close():d.removeAttribute("open"));
 });
 if(openDetails)open("details");
 const button=root.querySelector("[data-family-export]"),status=root.querySelector("[data-family-report-status]");
 if(!button)return;
 const gate=familyReportPermission(auth,player);
 button.addEventListener("click",async()=>{
  if(!gate.allowed()){status.textContent=c.denied;return;}
  button.disabled=true;status.textContent=c.preparing;
  try{
   const fresh=await reportReadDeadline(()=>new IndividualProgressService(client).load(String(player.id??player.player_id),"FAMILIES"),12000);
   if(!current()||!gate.allowed())throw Error(c.denied);
   const reportModel=familyDashboardModel(fresh,selection);
   let peer=null;
   if(reportModel.scope&&!selection.from&&!selection.to&&reportModel.rows.length){
    try{
     const aggregates=await loadPrivatePeerBenchmark(client,{playerId:player.id??player.player_id,mode:"FAMILIES",teamSeasonId:reportModel.scope.team_season_id});
     peer=projectPrivateReview(player,fresh,reportModel.scope.team_season_id,null,aggregates);
    }catch{/* optional anonymous benchmark */}
   }
   await photoTask;
   if(!current()||!gate.allowed())throw Error(c.denied);
   showPreparedReport({title:"IQBasket_Family",html:renderFamilyReport(reportModel,player,locale,selection,photo,peer,renderPersonalMatchIntelligence(fresh,selection,locale,{family:true})),host:button,authorize:()=>current()?gate.authorize():null});
   status.textContent="";
  }catch{if(current())status.textContent=c.error;}
  finally{if(button.isConnected)button.disabled=false;}
 });
}
