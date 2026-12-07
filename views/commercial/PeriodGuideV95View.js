/** Three small evidence panels; use authorized dashboard projection only. */
import {ESSENTIAL_GUIDE_V95} from "../../locales/essentialGuideV95.js";
import {essentialCopy} from "./EssentialDashboardV95View.js";
import {guidePeriodV95} from "../../domain/commercial/PeriodGuideV95.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function renderPeriodGuideV95(profile,data,{locale="es",individual=false}={}){
 const copy=ESSENTIAL_GUIDE_V95[locale]||ESSENTIAL_GUIDE_V95.es,base=essentialCopy(locale),fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1}),model=guidePeriodV95(profile,data,{individual});
 const text=f=>esc((copy[f.key]||base[f.key]||copy.noEvidence).replace(/\{(\d+)\}/g,(_,i)=>typeof f.values[Number(i)]==="number"?fmt.format(f.values[Number(i)]):String(f.values[Number(i)]??"")));
 const list=facts=>facts.length?"<ul>"+facts.map(f=>"<li>"+text(f)+"</li>").join("")+"</ul>":"<p>"+esc(copy.noEvidence)+"</p>";
 return `<section class="iq-pd-card" data-period-guide-v95><h2>${esc(copy.title)}</h2><p class="iq-pd-note">${esc(copy.intro)}</p><details><summary>${esc(copy.evidence)}</summary>${list(model.facts)}</details><details><summary>${esc(copy.review)}</summary>${list(model.review)}</details><details><summary>${esc(copy.next)}</summary><p>${esc(copy[model.action])}</p></details><small>${esc(copy.periodHint)}</small></section>`;
}
