/** Shared panel for the existing Comparativa tab and Player 360.
 * A mount owns its own DOM and snapshot; stale async responses cannot render on navigation.
 */
import { BenchmarkService } from "../../services/player360/BenchmarkService.js";
import { projectBenchmark } from "../../services/player360/BenchmarkService.js";
import { BENCHMARK_METRICS } from "../../domain/stats/BenchmarkEngine.js";
import { I18n } from "../../services/I18nService.js";
import { copyFor, escape, intelligenceStyles, renderTeamIntelligence } from "./PlayerIntelligenceRenderer.js";

export class Player360BenchmarkPanelV58 {
 constructor({client,auth,getContext=()=>({})}={}){
  this.service=new BenchmarkService(client,auth);this.getContext=getContext;
 }
 async mount(root){
  if(!root)return;
  const locale=I18n.getLocale?.()||"es",c=copyFor(locale),t=k=>escape(c[k]);
  root.innerHTML=intelligenceStyles+`<section class="iq-intel" aria-label="${t("title")}"><div class="iq-intel-card"><h2>${t("title")}</h2><p>${t("scope")}</p><p role="status">${t("loading")}</p></div></section>`;
  const anchor=root.querySelector(".iq-intel");
  let snapshot;
  try{snapshot=await this.service.load(this.getContext());}
  catch(error){
    if(anchor.isConnected&&root.contains(anchor))anchor.innerHTML=`<div class="iq-intel-card"><h2>${t("title")}</h2><p role="status">${t(error.message==="BENCHMARK_LICENSE"?"license":error.message==="BENCHMARK_DENIED"?"denied":"unavailable")}</p></div>`;
    return;
  }
  if(!anchor.isConnected||!root.contains(anchor))return;
  const state={from:"",to:"",positionOnly:false,metric:"all"};
  anchor.innerHTML=`<header class="iq-intel-card"><h2>${t("title")}</h2><p>${t("scope")}</p><form class="iq-intel-filters"><label>${t("metric")}<select name="metric"><option value="all">${t("all")}</option>${BENCHMARK_METRICS.map(m=>`<option value="${m.code}">${t(m.code)}</option>`).join("")}</select></label><label>${t("sample")}<select name="cohort"><option value="team">${t("team")}</option><option value="position" ${snapshot.player.primary_position||snapshot.player.primaryPosition||snapshot.player.position?"":"disabled"}>${t("position")}</option></select></label><label>${t("from")}<input type="date" name="from"></label><label>${t("to")}<input type="date" name="to"></label><button type="submit">${t("apply")}</button><button type="reset">${t("reset")}</button></form><p data-intel-error role="alert"></p></header><div class="iq-intel" data-intel-output></div>`;
  const form=anchor.querySelector("form"),output=anchor.querySelector("[data-intel-output]"),error=anchor.querySelector("[data-intel-error]");
  const paint=()=>{try{output.innerHTML=renderTeamIntelligence(projectBenchmark(snapshot,state),locale,state);}catch{output.innerHTML=`<p role="alert">${t("unavailable")}</p>`;}};
  form.addEventListener("submit",e=>{
    e.preventDefault();
    const values=new FormData(form),from=String(values.get("from")||""),to=String(values.get("to")||"");
    if(from&&to&&from>to){error.textContent=c.invalid;return;}
    Object.assign(state,{from,to,metric:String(values.get("metric")),positionOnly:values.get("cohort")==="position"});error.textContent="";paint();
  });
  form.addEventListener("reset",()=>{Object.assign(state,{from:"",to:"",positionOnly:false,metric:"all"});error.textContent="";paint();});
  paint();
 }
}
export default Player360BenchmarkPanelV58;
