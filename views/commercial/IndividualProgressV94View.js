/** Accessible, responsive individual history view. Filtering is over authorized rows only. */
import {renderPersonalMatchIntelligence} from "./MatchIntelligenceV104View.js";
import {familyDashboardModel} from "../../domain/commercial/FamilyDashboardV103.js";
import {familyCopy,familyMetricExplanation} from "../../locales/familyDashboardV103.js";
import {familyStyles,renderFamilyHero,renderFamilyGuide,renderFamilyHalves,renderFamilyNav,familyScreen,bindFamilyDashboard,familyReportPermission} from "./FamilyDashboardV103View.js";
import {renderIndividualDecision} from "./DecisionDashboardV101View.js";
import {mountPrivatePeerReview} from "./PrivatePeerReview.js";
import {mountPersonalIntelligence} from "../player360/PlayerIntelligenceRenderer.js";
import {inPeriod} from "../../domain/commercial/PackageDashboardMetrics.js";
import {individualProgress,progressSeasons,progressSeries,PROGRESS_METRICS} from "../../domain/commercial/IndividualProgressV94.js";
import {INDIVIDUAL_PROGRESS_LOCALES} from "../../locales/individualProgressV94.js";
import {essentialIndividual} from "../../domain/commercial/EssentialDashboardV95.js";
import {renderEssentialDashboard,essentialCopy} from "./EssentialDashboardV95View.js";
import {renderPeriodGuideV95} from "./PeriodGuideV95View.js";
import {bindLocalAssistantV95} from "./LocalAssistantV95View.js";
import {renderPeriodPresetsV95,bindPeriodPresetsV95} from "./PeriodPresetsV95View.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const css=`<style>
.iq-progress{display:grid;gap:14px;min-width:0}.iq-progress .iq-pd-filters label{flex-basis:180px}.iq-progress figure{margin:0;min-width:0}.iq-progress svg{display:block;width:100%;height:auto;max-height:380px}.iq-progress .iq-f103-ring{width:56px;height:56px}.iq-progress-table{overflow:auto;max-width:100%;border:1px solid #d5cde6;border-radius:9px}.iq-progress table{width:100%;border-collapse:collapse;font-size:13px;text-align:right}.iq-progress th,.iq-progress td{padding:9px;border-bottom:1px solid #e1dcec;white-space:nowrap}.iq-progress th:first-child,.iq-progress td:first-child{text-align:left}.iq-progress th{font-weight:650}.iq-progress .legend{display:flex;gap:14px;flex-wrap:wrap;font-size:12px}.iq-progress .legend span{display:flex;align-items:center;gap:5px}.iq-progress .legend i{display:inline-block;width:13px;height:4px}.iq-progress .iq-pd-kpi span{min-height:2.5em}.iq-progress details summary{cursor:pointer;padding:9px;font-weight:600}.iq-progress .progress-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
</style>`;
export function mountIndividualProgress(root,snapshot,{locale="es",state={},field="pir",profile="PLAYERS",client=null,player=null,auth=null}={}){
 if(!root)return;
 const copy=INDIVIDUAL_PROGRESS_LOCALES[locale]||INDIVIDUAL_PROGRESS_LOCALES.es,t=k=>esc(copy[k]||k);
 const seasons=progressSeasons(snapshot),valid=new Set(seasons.map(s=>s.id));
 if(state.seasonId===undefined||state.seasonId&&!valid.has(state.seasonId))state.seasonId=seasons[0]?.id||"";
 const contexts=()=>snapshot.seasons.filter(s=>!state.seasonId||s.season_id===state.seasonId);
 if(!contexts().some(s=>s.team_season_id===state.teamSeasonId))state.teamSeasonId="";
 if(!valid.has(state.compareId)||state.compareId===state.seasonId||!state.seasonId)state.compareId="";
 if(!PROGRESS_METRICS.includes(state.metric))state.metric=field==="efficiency"?"efficiency":profile==="FAMILIES"?"pir":"minutes";
 state.cumulative=state.cumulative===undefined?profile!=="FAMILIES":state.cumulative!==false;
 state.from=state.from||"";state.to=state.to||"";
 const fmt=v=>v==null||!Number.isFinite(Number(v))?"N/D":esc(new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(Number(v)));
 const name=id=>seasons.find(s=>s.id===id)?.name||copy.all;
 const options=(value,items)=>items.map(([k,v])=>`<option value="${esc(k)}" ${k===value?"selected":""}>${esc(v)}</option>`).join("");
 const metrics=PROGRESS_METRICS;
 const card=(label,v)=>`<article class="iq-pd-kpi"><span>${t(label)}</span><strong>${fmt(v)}${label==="attendance"&&v!=null?"%":""}</strong></article>`;
 const plot=(series,labels)=>{
  const validValues=series.flatMap(s=>s.map(p=>p.value).filter(v=>v!==null));
  if(!validValues.length)return `<p>${t("noData")}</p>`;
  const min=Math.min(0,...validValues),max=Math.max(1,...validValues),count=Math.max(1,...series.map(s=>s.length));
  const x=i=>48+(count===1?133:266*(i-1)/(count-1)),y=v=>172-144*(v-min)/(max-min);
  const colors=["#7451b8","#087d77"];
  const paths=series.map((s,j)=>{
   let d="",gap=true;for(const p of s){if(p.value===null){gap=true;continue;}d+=(gap?"M":"L")+x(p.index).toFixed(2)+" "+y(p.value).toFixed(2)+" ";gap=false;}
   return `<path d="${d}" fill="none" stroke="${colors[j]}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>${s.filter(p=>p.value!==null).map(p=>`<circle cx="${x(p.index)}" cy="${y(p.value)}" r="2.7" fill="${colors[j]}"><title>${esc(p.date)} · ${fmt(p.value)}</title></circle>`).join("")}`;
  }).join("");
  const ticks=Array.from({length:5},(_,i)=>min+(max-min)*i/4);
  return `<figure><svg viewBox="0 0 330 205" role="img" aria-label="${t(state.metric)} · ${t(state.cumulative?"cumulative":"perGame")}"><g font-size="9" fill="currentColor">${ticks.map(v=>`<line x1="48" y1="${y(v)}" x2="314" y2="${y(v)}" stroke="#d8d0e7"/><text x="43" y="${y(v)+3}" text-anchor="end">${fmt(v)}</text>`).join("")}<text x="48" y="191">${labels.length>1?"1":esc(series[0]?.[0]?.date?.slice(5)||"")}</text>${count>1?`<text x="314" y="191" text-anchor="end">${labels.length>1?count:esc(series[0]?.at(-1)?.date?.slice(5)||"")}</text>`:""}</g>${paths}</svg><figcaption class="legend">${labels.map((l,i)=>`<span><i style="background:${colors[i]}"></i>${esc(l)}</span>`).join("")}</figcaption></figure>`;
 };
 const table=(headers,rows)=>`<div class="iq-progress-table"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((v,i)=>i===0?`<th scope="row">${esc(v)}</th>`:`<td>${fmt(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
 let error="";
 function paint(){
  const a=individualProgress(snapshot,{seasonId:state.seasonId,teamSeasonId:state.teamSeasonId,from:state.from,to:state.to});
  const comparable=state.compareId&&state.seasonId&&state.compareId!==state.seasonId;
  const first=comparable?individualProgress(snapshot,{seasonId:state.seasonId}):a;
  const second=comparable?individualProgress(snapshot,{seasonId:state.compareId}):null;
  const allSeries=[progressSeries(first,state.metric,state.cumulative),...(second?[progressSeries(second,state.metric,state.cumulative)]:[])];
  const labels=[name(state.seasonId),...(second?[name(state.compareId)]:[])];
  const accumulated=progressSeries(first,state.metric,true),raw=state.metric==="training"?first.training:first.rows;
  const latest=raw.at(-1),latestLabel=state.metric==="training"?copy.latestSession:copy.latestGame;
  const stats=["minutes","points","rebounds","assists","pir","efficiency","training"];
  const family=profile==="FAMILIES",fc=familyCopy(locale),familyOptions=family?{copy:fc,explain:key=>familyMetricExplanation(key,locale)}:false;
  const selection={seasonId:state.seasonId,teamSeasonId:state.teamSeasonId,from:state.from,to:state.to};
  const fm=family?familyDashboardModel(snapshot,selection):null;
  const matchIntel=renderPersonalMatchIntelligence(snapshot,selection,locale,{family});
  const explanation=family?`<p class="iq-pd-note">${esc(fc.detailIntro)}</p><p class="iq-pd-note">${esc(familyMetricExplanation(state.metric,locale))}</p>`:"";
  const detailed=`  <div class="iq-pd-card"><h2>${t("title")}</h2>${explanation}<div class="progress-controls"><label>${t("metric")}<select data-progress-metric>${options(state.metric,metrics.map(k=>[k,copy[k]]))}</select></label><label>${t("cumulative")}<select data-progress-mode>${options(state.cumulative?"total":"per",[["total",copy.cumulative],["per",copy.perGame]])}</select></label></div>${second?`<p class="iq-pd-note">${t("compareNote")}</p>`:""}${latest?`<p class="iq-pd-note"><strong>${esc(latestLabel)} · ${esc(latest.date)}${latest.opponent?" · "+esc(latest.opponent):""}: ${fmt(latest[state.metric])} ${t(state.metric)}</strong>${state.cumulative?" · "+t("cumulative")+": "+fmt(accumulated.at(-1)?.value):""}</p>`:""}${plot(allSeries,labels)}
  <details><summary>${t("data")}</summary>${table([copy.date,copy[state.metric],copy.cumulative],raw.map((r,i)=>[r.date+(r.opponent?" · "+r.opponent:""),r[state.metric],accumulated[i]?.value]))}</details></div>
  <div data-private-intelligence></div>
  ${family?`<div data-v95-local-assistant></div>`:""}
  <details class="iq-pd-card" data-progress-advanced ${state.advancedOpen||family?"open":""}><summary>${esc(family?fc.data:essentialCopy(locale).advanced)}</summary><h2>${t("totals")}</h2><div class="iq-pd-kpis">${stats.filter(k=>k!=="minutes").map(k=>card(k,a.totals[k])).join("")}</div><h2>${t("average")}</h2>${table([copy.metric,name(state.seasonId)],stats.map(k=>[copy[k],a.averages[k]]))}</details>
  ${second?`<div class="iq-pd-card"><h2>${t("comparison")}</h2><p class="iq-pd-note">${t("compareNote")}</p>${table([copy.metric,name(state.seasonId),name(state.compareId)],[[copy.games,first.games,second.games],[copy.sessions,first.sessions,second.sessions],...stats.map(k=>[copy[k]+" · "+copy.totals,first.totals[k],second.totals[k]]),...stats.map(k=>[copy[k]+" · "+copy.average,first.averages[k],second.averages[k]])])}</div>`:""}`;

  const coverage=a.games===null&&a.rows.length?`<p class="iq-pd-note" role="status">${t("participationReview")}</p>`:"";
  root.innerHTML=css+(family?familyStyles:"")+`<section class="iq-progress"><div class="iq-pd-card"><h2>${t("title")}</h2><p class="iq-pd-note">${t("scope")}</p><form class="iq-pd-filters" data-progress-form><label>${t("season")}<select name="seasonId">${options(state.seasonId,[["",copy.all],...seasons.map(s=>[s.id,s.name])])}</select></label><label>${t("team")}<select name="teamSeasonId">${options(state.teamSeasonId,[["",copy.allTeams],...contexts().map(s=>[s.team_season_id,s.team_name+(state.seasonId?"":" · "+s.season_name)])])}</select></label><label>${t("compare")}<select name="compareId" ${!state.seasonId?"disabled":""}>${options(state.compareId,[["",copy.none],...seasons.filter(s=>s.id!==state.seasonId).map(s=>[s.id,s.name])])}</select></label><label>${t("from")}<input type="date" name="from" value="${esc(state.from)}"></label><label>${t("to")}<input type="date" name="to" value="${esc(state.to)}"></label>${renderPeriodPresetsV95(locale,state.from,state.to,Boolean(comparable))}<button type="submit">${t("apply")}</button></form>${error?`<p role="alert">${esc(error)}</p>`:""}<p class="iq-pd-note">${esc(a.selected.flatMap(s=>s.teams).filter((v,i,x)=>x.indexOf(v)===i).join(" · "))}</p></div>

  ${coverage}
  ${family?`<div class="iq-family103">${renderFamilyHero(fm,player,locale)}${renderIndividualDecision(a,locale,{field,family:familyOptions})}${renderFamilyGuide(fm,locale)}${matchIntel}${renderFamilyNav(locale,!!client&&familyReportPermission(auth,player).allowed())}</div>
  ${familyScreen("peer",fc.peer,`<p>${esc(fc.peerIntro)}</p><div data-private-peer-review></div>`,locale)}
  ${familyScreen("halves",fc.halves,renderFamilyHalves(fm,locale),locale)}
  ${familyScreen("details",fc.details,detailed,locale)}`:`  <h2>${t("totals")} · ${esc(name(state.seasonId))}</h2>${renderEssentialDashboard(essentialIndividual(a),{locale,label:k=>copy[k]||k,format:(v,s)=>v===null?copy.noData:new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(v)+s})}

  ${renderIndividualDecision(a,locale,{field,contextCount:contexts().filter(s=>!state.teamSeasonId||s.team_season_id===state.teamSeasonId).length})}
  ${matchIntel}
  <div data-private-peer-review></div>
  ${renderPeriodGuideV95(profile,a,{locale,individual:true})}<div data-v95-local-assistant></div>

  ${detailed}`}</section>`;
  if(family)bindFamilyDashboard(root,{history:snapshot,player,client,auth,locale,selection,model:fm,openDetails:state.familyDetailOpen===true});
  bindLocalAssistantV95(root.querySelector("[data-v95-local-assistant]"),profile,a,{locale,individual:true,label:k=>copy[k]||k});
  if(!family&&client&&player)mountPrivatePeerReview(root.querySelector("[data-private-peer-review]"),{
   client,history:snapshot,player,mode:profile,seasonId:state.seasonId,teamSeasonId:state.teamSeasonId,locale,auth
  });
  const intelligenceRoot=root.querySelector("[data-private-intelligence]");
  // Honor the same per-context game-access field as the progression dashboard.
  const scopes=snapshot.seasons.filter(s=>(!state.seasonId||s.season_id===state.seasonId)&&(!state.teamSeasonId||s.team_season_id===state.teamSeasonId));
  if(scopes.length&&scopes.every(s=>s.game_access===true)){
   const ids=new Set(scopes.map(s=>s.team_season_id));
   try{mountPersonalIntelligence(intelligenceRoot,snapshot.games.filter(g=>ids.has(g.team_season_id)&&inPeriod(g,state.from,state.to)),locale,{family:familyOptions});}catch{intelligenceRoot.textContent=copy.noData;}
  }

  root.querySelector('[data-family-screen="details"]')?.addEventListener("close",()=>{state.familyDetailOpen=false;});
  root.querySelector("[data-progress-advanced]")?.addEventListener("toggle",e=>{state.advancedOpen=e.currentTarget.open;});
  const form=root.querySelector("[data-progress-form]");
  bindPeriodPresetsV95(form);
  form.elements.seasonId.addEventListener("change",e=>{state.seasonId=e.target.value;state.compareId="";state.teamSeasonId="";state.from="";state.to="";state.familyDetailOpen=false;paint();});
  form.elements.teamSeasonId.addEventListener("change",e=>{state.teamSeasonId=e.target.value;paint();});
  form.elements.compareId.addEventListener("change",e=>{state.compareId=e.target.value;if(family)state.familyDetailOpen=!!state.compareId;paint();});
  form.addEventListener("submit",e=>{e.preventDefault();const f=new FormData(form),from=String(f.get("from")||""),to=String(f.get("to")||"");if(from&&to&&from>to){error=copy.invalidPeriod;paint();return;}state.from=from;state.to=to;error="";paint();});
  root.querySelector("[data-progress-metric]").addEventListener("change",e=>{state.metric=e.target.value;if(family)state.familyDetailOpen=true;paint();});
  root.querySelector("[data-progress-mode]").addEventListener("change",e=>{state.cumulative=e.target.value==="total";if(family)state.familyDetailOpen=true;paint();});
 }
 paint();
}
