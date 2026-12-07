/** Shared quick filters. They invoke the existing form's normal submit path. */
import {datePresetV95} from "../../domain/commercial/DatePresetV95.js";
import {PERIOD_CAPTURE_V95} from "../../locales/periodCaptureV95.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function renderPeriodPresetsV95(locale,from="",to="",disabled=false){
 const copy=PERIOD_CAPTURE_V95[locale]||PERIOD_CAPTURE_V95.es;
 return `<div class="v95-period-presets" role="group" aria-label="${esc(copy.label)}">${["week","month","all"].map(key=>{const p=datePresetV95(key),selected=p.from===from&&p.to===to&&!disabled;return `<button type="button" data-v95-period="${key}" aria-pressed="${selected}" ${disabled?"disabled":""}>${esc(copy[key])}</button>`;}).join("")}${disabled?`<small>${esc(copy.compare)}</small>`:""}</div>`;
}
export function bindPeriodPresetsV95(form){
 if(!form?.elements?.from||!form?.elements?.to)return;
 form.querySelectorAll("[data-v95-period]").forEach(button=>button.addEventListener("click",()=>{
  if(button.disabled||!form.isConnected)return;
  const period=datePresetV95(button.dataset.v95Period);
  if(!period)return;
  form.elements.from.value=period.from;form.elements.to.value=period.to;
  form.requestSubmit();
 }));
}
