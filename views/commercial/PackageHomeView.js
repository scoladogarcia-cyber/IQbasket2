/** Responsive, read-only landing dashboards. Existing routes and shell stay intact. */
import {renderTeamMatchIntelligence,bindMatchSimulator} from "./MatchIntelligenceV104View.js";
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";
import {strictRouteAllowedV95} from "../../domain/commercial/StrictRouteScopeV95.js";
import {resolvePackageNavigation} from "../../domain/commercial/PackageNavigationPolicy.js";
import {TranslationStore} from "../../services/TranslationStore.js";
import {I18n} from "../../services/I18nService.js";
import {ROUTE_PERMISSIONS} from "../../security/permissions.js";
import {PackageDashboardService,PACKAGE_READ,dashboardDeadline} from "../../services/commercial/PackageDashboardService.js";
import {mountDashboardPlayerReview} from "./DashboardPlayerReview.js";
import {DataStore} from "../../services/DataStore.js";
import {mountIndividualProgress} from "./IndividualProgressV94View.js";
import {INDIVIDUAL_PROGRESS_LOCALES} from "../../locales/individualProgressV94.js";
import {PACKAGE_DASHBOARD_LOCALES} from "../../locales/packageDashboardsV91.js";
import {getPlayerValuation,setPlayerValuation} from "../PlayerValuationPreference.js";
import {observed} from "../../domain/commercial/PackageDashboardMetrics.js";
import {essentialDashboard} from "../../domain/commercial/EssentialDashboardV95.js";
import {renderEssentialDashboard,essentialCopy} from "./EssentialDashboardV95View.js";
import {renderPeriodGuideV95} from "./PeriodGuideV95View.js";
import {bindLocalAssistantV95} from "./LocalAssistantV95View.js";
import {Permission} from "../../security/permissions.js";
import {renderPeriodPresetsV95,bindPeriodPresetsV95} from "./PeriodPresetsV95View.js";
import {quickActionsV95} from "../../domain/commercial/QuickActionsV95.js";
import {QUICK_ACTION_V95} from "../../locales/quickActionV95.js";
import {renderTeamDecision,renderActivityDecision,renderShotDecision,bindShotDecision,renderLineupDecision} from "./DecisionDashboardV101View.js";
const labels={team:"team",players:"players",games:"games",lineups:"lineups",advanced:"advanced_stats",heatmap:"heatmap_analysis",reports:"reports",training:"player360.training.nav",comparator:"comparator",ask:"ask_ai",passport:"player_passport",nutrition:"player360.nutrition.nav",family:"family_workspace","family-advisor":"family_advisor",player360:"player360"};
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const requests=new WeakMap();
const name=p=>p?.name||[p?.first_name??p?.firstName,p?.last_name??p?.lastName].filter(Boolean).join(" ");
const styles=`<style>
.iq-pd{max-width:1320px;margin:auto;padding:clamp(12px,2.6vw,28px);display:grid;gap:16px;color:var(--text-primary,#172033)}
.iq-pd *{box-sizing:border-box;min-width:0}
.iq-pd h1,.iq-pd h2,.iq-pd p{margin:0}.iq-pd h1{font-size:clamp(22px,3.5vw,32px);line-height:1.2}
.iq-pd h2{font-size:17px;line-height:1.35}
.iq-pd-hero{background:linear-gradient(125deg,#35215d,#6342a0);color:#fff;border-radius:16px;padding:20px;display:grid;gap:8px}
.iq-pd-hero h1{color:#fff!important}.iq-pd-hero p{color:#f0e9ff;overflow-wrap:anywhere}
.iq-pd-filters{display:flex;flex-wrap:wrap;gap:10px;align-items:end}.iq-pd-filters label{display:grid;gap:4px;font-size:13px;flex:1 1 145px;min-width:0}.iq-pd-filters input,.iq-pd-filters select{width:100%;min-width:0;max-width:100%}.iq-pd-filters input[type=date]{appearance:none;-webkit-appearance:none}.iq-pd-athletes{display:grid;gap:8px}.iq-pd-athletes summary{cursor:pointer;min-height:44px;padding:10px;border:1px solid #b7b0cc;border-radius:8px}.iq-pd-athlete-list{display:grid;gap:6px}.iq-pd-athlete-list button{background:var(--card-bg,#fff);color:var(--text-primary,#172033);text-align:left;overflow-wrap:anywhere}.iq-pd-athlete-list button[aria-pressed=true]{background:#593592;color:white}.iq-pd-pagination{display:flex;align-items:center;justify-content:space-between;gap:8px}.iq-pd-pagination button:disabled{opacity:.5;cursor:default}
.iq-pd input,.iq-pd select,.iq-pd button,.iq-pd a{min-height:44px;font:inherit;border:1px solid #b7b0cc;border-radius:8px;padding:8px;color:#172033;background:#fff}
.iq-pd button{background:#593592;color:#fff;cursor:pointer;font-weight:700}
.iq-pd :focus-visible{outline:3px solid #9664ed;outline-offset:3px}
.iq-pd-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(145px,100%),1fr));gap:10px}
.iq-pd-kpi,.iq-pd-card{border:1px solid #c9c5d9;border-radius:14px;padding:15px;background:var(--card-bg,#fff);color:var(--text-primary,#172033);display:grid;gap:9px;overflow-wrap:anywhere}
.iq-pd-kpi strong{font-size:clamp(19px,3.4vw,29px);font-variant-numeric:tabular-nums;color:inherit}
.iq-pd-kpi span,.iq-pd-note{font-size:13px;line-height:1.45}
.iq-pd-columns{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:12px;align-items:start}
.iq-pd-rows{display:grid;gap:8px}.iq-pd-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px;align-items:center;border-bottom:1px solid #d5cde6;padding:7px 0}
.iq-pd-row span{overflow-wrap:anywhere;font-size:13px}.iq-pd-row strong{font-variant-numeric:tabular-nums;font-size:14px}
.iq-pd-chart{display:grid;gap:9px}.iq-pd-track{height:8px;background:#ddd5ee;border-radius:6px;overflow:hidden}.iq-pd-fill{height:100%;background:#7451b8;border-radius:6px}.iq-pd-fill[data-negative]{background:#b45309}
.iq-pd-linkgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:8px}.iq-pd-linkgrid a{text-decoration:none;display:flex;align-items:center;font-weight:600;overflow-wrap:anywhere}
@media(max-width:720px){.iq-pd-filters{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}.iq-pd-filters button[type=submit]{grid-column:1/-1}.iq-pd-columns{grid-template-columns:1fr}.iq-pd-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.iq-pd-filters input,.iq-pd-filters select{width:100%}}
@media(max-width:350px){.iq-pd-kpis{grid-template-columns:1fr}}
</style>`;
export async function renderPackageHome(container,route,auth,context={}){
 if(!container)return;
 const pkg=PACKAGE_NAVIGATION.find(p=>p.home===route);
 const access=resolvePackageNavigation({role:auth.getEffectiveRole(context),verifiedPackageIds:context.verifiedPackageIds});
 const service=new PackageDashboardService(auth,context);
 const locale=I18n.getLocale?.()||"es",dict=PACKAGE_DASHBOARD_LOCALES[locale]||PACKAGE_DASHBOARD_LOCALES.es;
 const t=k=>esc(dict[k]||k);
 const translate=k=>esc(TranslationStore.t(k));
 const req={};requests.set(container,req);
 const current=()=>requests.get(container)===req&&container.isConnected;
 const id=pkg?.id;
 if(!pkg||(context.strictSnapshot?!strictRouteAllowedV95(context.strictSnapshot,route):!access.ids.includes(id))||!service.allowed(id,id==="FAMILIES"?{}:context)){
  container.textContent=TranslationStore.t("packages.unavailable");return;
 }
 let state={playerId:"",from:"",to:"",familySeasonId:"",coachScope:"active",field:getPlayerValuation().field};
 let seq=0, last=null, familyPage=0, familyMenuOpen=false, advancedOpen=false;
 const essentialLabels=essentialCopy(locale);
 const progressStates=new Map(),progressCopy=INDIVIDUAL_PROGRESS_LOCALES[locale]||INDIVIDUAL_PROGRESS_LOCALES.es;
 const format=(v,suffix="")=>observed(v)===null?t("noData"):esc(new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(Number(v))+suffix);
 const stat=(k,v,suffix="")=>`<article class="iq-pd-kpi"><span>${t(k)}</span><strong>${format(v,suffix)}</strong></article>`;
 const cards=items=>`<div class="iq-pd-kpis">${items.join("")}</div>`;
 const panel=(k,html)=>`<section class="iq-pd-card"><h2>${t(k)}</h2>${html}</section>`;
 const textrow=(label,v)=>`<div class="iq-pd-row"><span>${esc(label)}</span><strong>${v}</strong></div>`;
 const empty=()=>`<p class="iq-pd-note">${t("empty")}</p>`;
 const chart=rows=>{
  if(!rows?.length)return empty();
  const visible=rows.slice(-12);
  const max=Math.max(1,...visible.flatMap(r=>[Math.abs(observed(r.value)??0),Math.abs(observed(r.other)??0)]));
  return `<div class="iq-pd-chart">${visible.map(r=>`<div>${textrow([r.date,r.label,r.unclosed?dict.unclosedGames:""].filter(Boolean).join(" · "),format(r.value)+(r.other!==undefined?" / "+format(r.other):""))}${[r.value,...(r.other!==undefined?[r.other]:[])].map(v=>observed(v)===null?"":`<div class="iq-pd-track" aria-hidden="true"><div class="iq-pd-fill" ${Number(v)<0?"data-negative":""} style="width:${Math.min(100,Math.abs(Number(v))/max*100)}%"></div></div>`).join("")}</div>`).join("")}</div>`;
 };
 const links=(data)=>{
  // Family links never fall back to a roster or other player. Use only scoped family routes.
  const grant=context.strictSnapshot?.grants?.find(g=>g.packageId===id);
  const routes=context.strictSnapshot&&!context.strictSnapshot.globalSuperadmin?(grant?.routeKeys||[]):id==="FAMILIES"?["family","family-advisor"]:pkg.routes;
  const scope=id==="FAMILIES"?{}:{...context,playerId:data?.player?.id,playerTeamId:context.teamId};
  return panel("quick",`<div class="iq-pd-linkgrid">${routes.filter(k=>labels[k]&&ROUTE_PERMISSIONS[k]&&auth.can?.(ROUTE_PERMISSIONS[k],scope)&&auth.canPreview?.(ROUTE_PERMISSIONS[k],scope)).map(k=>{
    const pid=id==="FAMILIES"?data?.player?.player_id:data?.player?.id;
    const targetId=context.strictSnapshot?.routeTargets?.[k]||pid;
    const target=targetId&&["family","passport","player360","nutrition"].includes(k)?k+"/"+encodeURIComponent(targetId):k;
    return `<a href="#/${esc(target)}">${translate(labels[k])}</a>`;
  }).join("")}</div>`);
 };
 const counts=(values,keys)=>keys.map(k=>textrow(dict[k],format(values?.[k]))).join("");
 const goals=data=>panel("objectives",data?.objectives?textrow(dict.COMPLETED,format(data.objectives.completed)+" / "+format(data.objectives.total))+data.objectives.actions.slice(0,6).map(a=>textrow(a.title,t(a.status))).join("")+`<p class="iq-pd-note">${t("objectiveNote")}</p>`: `<p>${t("noData")}</p>`);
 const trainingAreas=data=>`<div class="iq-pd-columns">${panel("modalities",counts(data.modality,["TEAM","TECHNIFICATION","UNKNOWN"]))}${panel("focus",counts(data.focuses,["PHYSICAL","STRATEGIC","COGNITIVE","SKILLS"])+textrow(dict.unknownFocus,format(data.unclassifiedFocus))+`<p class="iq-pd-note">${t("focusNote")}</p>`)}</div>`;
 const shotPanel=shots=>shots?renderShotDecision(shots,locale):panel("shots",`<p>${t("noData")}</p>`);
 const lineupPanel=lineups=>panel("lineups",lineups===null?`<p>${t("noData")}</p>`:lineups?.length?lineups.slice(0,5).map(l=>`<div class="iq-pd-row"><span>${esc(l.names.join(" · "))}<br><small>${t("differential")}: ${format(l.differential)} · ${t("games")}: ${format(l.games)}</small></span><strong>${format(l.minutes," min")}</strong></div>`).join("")+`<p class="iq-pd-note">${t("lineupNote")}</p>`:empty());
 const renderBody=(data,includeShots=true)=>{
  if(data.empty){
   if(id==="FAMILIES"&&(data.noFamilyLink||data.unlicensed))return `<section class="iq-pd-card"><p>${t(data.noFamilyLink?"familyNoLink":"familyUnlicensed")}</p><a href="#/family">${t("openFamily")}</a></section>`;
   return empty();
  }
  if(id==="TEAMS")return (data.unclosed?`<p class="iq-pd-note">${t("unclosedGames")}: ${format(data.unclosed)}. ${t("unclosedNote")}</p>`:"")+(data.basicOnly?`<p class="iq-pd-note">${t("teamBasic")}</p>`:"")+cards([stat("games",data.games),stat("wins",data.wins),stat("losses",data.losses),stat("points",data.points),stat("against",data.against),...(data.matchIntel?[]:[stat("ortg",data.ortg),stat("net",data.net)]),stat("efg",data.efg,"%")])+`<div class="iq-pd-columns">${panel("results",chart(data.results))}${includeShots||!data.shots?shotPanel(data.shots):""}</div>`+lineupPanel(data.lineups);
  if(id==="COACHES")return cards([stat("sessions",data.sessions),stat("pending",data.pending),stat("minutes",data.minutes),stat("attendance",data.attendance,"%")])+`<div class="iq-pd-columns">${panel("progress",chart(data.results))}${panel("agenda",data.upcoming?.length?data.upcoming.slice(0,8).map(s=>textrow(s.title||"",esc(s.session_date))).join(""):empty())}</div>`+trainingAreas(data);
  if(id==="PLAYERS")return cards([stat("games",data.games),stat("minutes",data.minutes),stat("points",data.points),stat("valuation",data.value),stat("training",data.training?.minutes),stat("evaluations",data.evaluations)])+`<div class="iq-pd-columns">${panel("progress",chart(data.results))}${panel("training",chart(data.training?.results))}</div>`+goals(data)+(includeShots||!data.shots?shotPanel(data.shots):"");
  return (data.review?`<p class="iq-pd-note">${t("familyReview")}</p>`:"")+`<h2>${t("periodTotals")}</h2>`+cards([stat("games",data.career.games),stat("minutes",data.career.minutes),stat("training",data.career.training),stat("sessions",data.career.sessions),stat("attendance",data.career.attendance,"%")])+`<div class="iq-pd-columns">${panel("recent",chart(data.recent))}${panel("agenda",data.periodAvailable?(data.upcoming?.length?data.upcoming.map(s=>textrow(s.title||"",esc(s.session_date))).join(""):empty()):`<p>${t("noData")}</p>`)}</div>`+goals(data)+`<p class="iq-pd-note">${t(data.review?"reviewPeriod":"familyPeriodNote")}</p>`;
 };
 function renderEssentialBody(data){
  if(data.empty)return renderBody(data);
  const summary=renderEssentialDashboard(essentialDashboard(id,data),{locale,label:k=>dict[k]||k,format:(v,s)=>observed(v)===null?dict.noData:new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(v)+s});
  const visual=id==="TEAMS"?renderTeamDecision(data,locale):renderActivityDecision(id,data,locale,id==="PLAYERS"?(state.field==="efficiency"?"FIBA (EFF)":"PIR"):dict.minutes,dict);
  const shots=["TEAMS","PLAYERS"].includes(id)&&data.shots?shotPanel(data.shots):"";
  const lineups=id==="TEAMS"?renderLineupDecision(data.lineups,locale):"";
  return summary+visual+renderTeamMatchIntelligence(data.matchIntel,locale,{coach:id==="COACHES"})+shots+lineups+renderPeriodGuideV95(id,data,{locale})+`<div data-v95-local-assistant></div>`+`<details class="iq-pd-card" data-essential-advanced ${advancedOpen?"open":""}><summary style="cursor:pointer;font-weight:650;min-height:44px;padding:10px 0">${esc(essentialLabels.advanced)}</summary>${renderBody(data,false)}</details>`;
 }
 function filters(data){
  if(data?.history&&["PLAYERS","FAMILIES"].includes(id))return "";
  const players=data?.players||[];
  const selected=data?.player?.player_id??data?.player?.id??state.playerId;
  const select=id!=="TEAMS"&&id!=="FAMILIES"&&!(id==="COACHES"&&state.coachScope==="mine")&&players.length?`<label>${t("player")}<select name="playerId">${id==="COACHES"?`<option value="">${t("all")}</option>`:""}${players.map(p=>{const pid=p.player_id??p.id;return `<option value="${esc(pid)}" ${String(pid)===String(selected)?"selected":""}>${esc(name(p)||dict.choosePlayer)}</option>`;}).join("")}</select></label>`:"";
  const seasons=id==="FAMILIES"&&data?.seasons?.length?`<label>${t("season")}<select name="familySeasonId"><option value="">${t("all")}</option>${data.seasons.map(s=>`<option value="${esc(s.team_season_id)}" ${String(s.team_season_id)===state.familySeasonId?"selected":""}>${esc([s.team_name,s.season_name].filter(Boolean).join(" · "))}</option>`).join("")}</select></label>`:"";
  const coach=id==="COACHES"&&!context.strictSnapshot?`<label>${t("coachScope")}<select name="coachScope"><option value="active" ${state.coachScope==="active"?"selected":""}>${t("activeTeam")}</option><option value="mine" ${state.coachScope==="mine"?"selected":""}>${t("mySessions")}</option></select></label>`:"";
  return `<form class="iq-pd-filters">${coach}${select}${seasons}<label>${t("from")}<input type="date" name="from" value="${esc(state.from)}"></label><label>${t("to")}<input type="date" name="to" value="${esc(state.to)}"></label>${id==="PLAYERS"?`<label>${t("valuation")}<select name="field"><option value="pir" ${state.field==="pir"?"selected":""}>PIR</option><option value="efficiency" ${state.field==="efficiency"?"selected":""}>FIBA (EFF)</option></select></label>`:""}${renderPeriodPresetsV95(locale,state.from,state.to)}<button type="submit">${t("apply")}</button></form>`;
 }
 function familySelector(data){
  if((id!=="FAMILIES"&&!(id==="PLAYERS"&&data?.history))||!data?.players?.length)return "";
  if(id==="PLAYERS"&&data.players.length===1)return "";
  const players=data.players,selected=String(data.player?.player_id??data.player?.id??state.playerId),pages=Math.ceil(players.length/10);
  familyPage=Math.min(Math.max(0,familyPage),pages-1);
  const choices=players.slice(familyPage*10,familyPage*10+10);
  return `<details class="iq-pd-athletes" ${familyMenuOpen?"open":""}><summary>${t("chooseAthlete")}: <strong>${esc(name(data.player)||"")}</strong></summary><div class="iq-pd-athlete-list">${choices.map(p=>{const pid=String(p.player_id??p.id);return `<button type="button" data-family-player="${esc(pid)}" aria-pressed="${pid===selected}">${esc(name(p)||dict.choosePlayer)}</button>`;}).join("")}</div>${pages>1?`<div class="iq-pd-pagination"><button type="button" data-family-page="-1" ${familyPage===0?"disabled":""}>${t("previousPage")}</button><span>${t("page")} ${familyPage+1}/${pages}</span><button type="button" data-family-page="1" ${familyPage===pages-1?"disabled":""}>${t("nextPage")}</button></div>`:""}</details>`;
 }
 function renderQuickActions(data){
  if(data?.review||data?.empty)return "";
  const available=quickActionsV95(id,auth,context).filter(a=>!context.strictSnapshot||context.strictSnapshot.globalSuperadmin||context.strictSnapshot.teamOperations.includes(a.key==="game"?"GAME_CREATE":"TRAINING_CREATE"));
  if(!available.length)return "";
  const copy=QUICK_ACTION_V95[locale]||QUICK_ACTION_V95.es;
  return `<section class="iq-pd-card" data-v95-quick-actions><h2>${esc(copy.title)}</h2><div class="v95-quick-actions">${available.map(a=>`<a href="${esc(a.href)}">${esc(copy[a.key])}</a>`).join("")}</div></section>`;
 }
 function show(data,error=false,loading=false){
  if(!current())return;
  const scope=data?.scope||service.activeScope();
  const header=data?.history?[name(data?.player)]:id==="FAMILIES"?[name(data?.player),data?.review?scope.teamName:data?.player?.team_name,data?.review?scope.seasonName:data?.player?.season_name]:id==="COACHES"&&state.coachScope==="mine"?[dict.mySessions]:[scope.teamName,scope.seasonName,id==="PLAYERS"?name(data?.player):""];
  container.innerHTML=styles+`<section class="iq-pd" data-package-dashboard="${id}"><header class="iq-pd-hero"><p>${translate(pkg.titleKey)}</p><h1>${t(id.toLowerCase())}</h1><p>${esc(header.filter(Boolean).join(" · "))}</p></header>
  <p class="iq-pd-note">${data?.history?esc(data.review?dict.familyReview:progressCopy.scope):t(id==="FAMILIES"?(data?.review?"familyReview":"familyNote"):id==="COACHES"&&state.coachScope==="mine"?"mySessionsNote":"scopeNote")}</p>${data&&!error&&!loading?renderQuickActions(data):""}${familySelector(data||last)}${filters(data||last)}
  <div role="status" aria-live="polite">${loading?t(data?"loadingDetails":"loading"):error?t(error==="period"?"invalidPeriod":error==="timeout"?"loadTimedOut":"unavailable"):data?.partial?t("partial"):""}</div>
  ${error?`<button type="button" data-retry-dashboard>${t("retryDashboard")}</button>`:""}${data&&!error?(data.history?`<div data-individual-progress></div>${!data.review&&!data.historyOnly?`<details class="iq-pd-card"><summary>${esc(progressCopy.details)} · ${esc(scope.teamName||"")} ${esc(scope.seasonName||"")}</summary>${renderBody(data)}</details>`:""}`:` ${["PLAYERS","FAMILIES"].includes(id)&&!data.empty?`<p class="iq-pd-note" role="status">${esc(progressCopy.unavailable)}</p>`:""}${renderEssentialBody(data)}`):""}${data&&!error&&!loading&&["TEAMS","COACHES"].includes(id)&&data.scope?.teamSeasonId&&data.coachScope!=="mine"?'<div data-dashboard-player-review></div>':""}${data&&!error&&!data.review?links(data):""}</section>`;
  bindShotDecision(container);
  if(data?.matchIntel&&id==="COACHES"){
   const uid=auth.getCurrentUser?.()?.id;
   const authorize=()=>current()&&service.activeScope().teamSeasonId===scope.teamSeasonId&&[Permission.VIEW_ADVANCED_TEAM_STATS,Permission.VIEW_GAMES,Permission.VIEW_PLAYER_STATS].every(p=>auth.can?.(p,scope)===true&&auth.canPreview?.(p,scope)===true)&&(!context.strictSnapshot||context.strictSnapshot.globalSuperadmin||context.strictSnapshot.teamOperations.includes("ADVANCED_READ"));
   let storage=null;try{storage=typeof localStorage==="undefined"?null:localStorage;}catch{}
   bindMatchSimulator(container,data.matchIntel,{locale,storage,storageKey:uid&&scope.teamId&&scope.teamSeasonId?["iq.match.v104",uid,scope.teamId,scope.teamSeasonId].map(encodeURIComponent).join(":"):"",authorize,verifyScheduled:async gameId=>{
     if(!authorize()||!data.matchIntel.rows.some(r=>r.id===gameId&&r.scheduled))return false;
     const {data:game,error}=await dashboardDeadline(service.client.from("games").select("id,team_id,team_season_id,play_state").eq("id",gameId).eq("team_id",scope.teamId).eq("team_season_id",scope.teamSeasonId).maybeSingle());
     return !error&&game?.id===gameId&&["SCHEDULED","READY"].includes(game.play_state)&&authorize();
    }});
  }
  if(data&&!error&&!loading&&!data.history&&!data.empty){
   const scopeLabel=[...header,state.from,state.to].filter(Boolean).join(" · ");
   const canExport=()=>current()&&["TEAMS","COACHES"].includes(id)&&auth.can?.(Permission.GENERATE_REPORT,scope)===true&&auth.canPreview?.(Permission.GENERATE_REPORT,scope)===true&&auth.can?.(Permission.EXPORT_REPORT,scope)===true&&auth.canPreview?.(Permission.EXPORT_REPORT,scope)===true&&(!context.strictSnapshot||context.strictSnapshot.globalSuperadmin||context.strictSnapshot.teamOperations.includes("TEAM_EXPORT"));
   bindLocalAssistantV95(container.querySelector("[data-v95-local-assistant]"),id,data,{locale,label:k=>dict[k]||k,scopeLabel,canExport});
  }
  const reviewRoot=container.querySelector("[data-dashboard-player-review]");
  if(reviewRoot&&data?.scope){
    const scope=data.scope;
    mountDashboardPlayerReview(reviewRoot,{auth,client:service.client,teamId:scope.teamId,teamSeasonId:scope.teamSeasonId,
      players:service.roster(scope),team:DataStore.getTeamById?.(scope.teamId)||{},initialPlayerId:state.playerId});
  }
  if(data?.history&&!error){
   const pid=String(data.player?.player_id??data.player?.id??"");
   if(!progressStates.has(pid))progressStates.set(pid,{});
   mountIndividualProgress(container.querySelector("[data-individual-progress]"),data.history,{locale,field:state.field,state:progressStates.get(pid),profile:id,client:service.client,player:data.player,auth});
  }
  container.querySelector("[data-essential-advanced]")?.addEventListener("toggle",e=>{advancedOpen=e.currentTarget.open;});
  container.querySelector(".iq-pd-athletes")?.addEventListener("toggle",event=>{familyMenuOpen=event.currentTarget.open;});
  container.querySelectorAll("[data-family-page]").forEach(button=>button.addEventListener("click",()=>{familyPage+=Number(button.dataset.familyPage);familyMenuOpen=true;show(data,error,loading);}));
  container.querySelectorAll("[data-family-player]").forEach(button=>button.addEventListener("click",()=>{state={...state,playerId:button.dataset.familyPlayer,familySeasonId:""};familyMenuOpen=false;void load();}));
  container.querySelector("[data-retry-dashboard]")?.addEventListener("click",()=>void load());
  const filterForm=container.querySelector("form.iq-pd-filters:not([data-progress-form])");
  bindPeriodPresetsV95(filterForm);
  filterForm?.addEventListener("submit",event=>{
   event.preventDefault();const f=new FormData(event.currentTarget);
   const nextPlayer=String(f.get("playerId")??(id==="FAMILIES"?last?.player?.player_id??state.playerId:state.playerId));
   const oldPlayer=String(last?.player?.player_id??last?.player?.id??state.playerId);
   const coachScope=String(f.get("coachScope")||"active");
   state={coachScope,playerId:id==="COACHES"&&coachScope==="mine"?"":nextPlayer,from:String(f.get("from")||""),to:String(f.get("to")||""),field:String(f.get("field")??state.field),familySeasonId:nextPlayer===oldPlayer?String(f.get("familySeasonId")||""):""};
   if(id==="PLAYERS")setPlayerValuation(state.field);
   void load();
  });
 }
 async function load(){
  const n=++seq;
  if(state.from&&state.to&&state.from>state.to){show(last,"period");return;}
  show(null,false,true);
  let partial=null;
  try{
   const data=await dashboardDeadline(service.load(id,{...state,onProgress:value=>{if(n===seq&&current()){partial=value;show(value,false,true);}}}),25000);
   if(n!==seq||!current())return;
   last=data;
   if(["FAMILIES","PLAYERS"].includes(id)&&data.player){state.playerId=String(data.player.player_id??data.player.id);const ix=data.players.findIndex(p=>String(p.player_id??p.id)===state.playerId);if(ix>=0)familyPage=Math.floor(ix/10);}
   show(data);
  }catch(error){
   if(n!==seq||!current())return;
   console.warn("[PackageDashboard]",id,error?.code||"LOAD_FAILED");
   if(partial){last=partial;show({...partial,partial:true});}else show(null,error?.message==="DASHBOARD_TIMEOUT"?"timeout":true);
  }finally{if(n===seq)seq++;}

 }
 await load();
}
