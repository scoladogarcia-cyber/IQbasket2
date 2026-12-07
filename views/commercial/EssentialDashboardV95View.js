/** Stateless accessible presentation, using existing dashboard typography and cards. */
import {ESSENTIAL_DASHBOARD_V95} from "../../locales/essentialDashboardV95.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function essentialCopy(locale){return ESSENTIAL_DASHBOARD_V95[locale]||ESSENTIAL_DASHBOARD_V95.es;}
export function renderEssentialDashboard(model,{locale="es",label,format,includeCards=true}){
 const c=essentialCopy(locale),fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
 const message=f=>esc(c[f.key].replace(/\{(\d+)\}/g,(_,i)=>typeof f.values[Number(i)]==="number"?fmt.format(f.values[Number(i)]):String(f.values[Number(i)]??"")));
 if(!model.cards.length)return "";
 return '<section class="iq-pd-card" data-essential-dashboard><h2>'+esc(c.summary)+'</h2>'+
 (includeCards?'<div class="iq-pd-kpis">'+model.cards.map(k=>'<article class="iq-pd-kpi"><span>'+esc(label(k.key))+'</span><strong>'+esc(format(k.value,k.suffix))+'</strong></article>').join("")+'</div>':"")+
 '<h2>'+esc(c.interpretation)+'</h2><ul style="margin:0;padding-inline-start:20px;line-height:1.55">'+(model.facts.length?model.facts.map(f=>'<li>'+message(f)+'</li>').join(""):'<li>'+esc(c.noEvidence)+'</li>')+'</ul></section>';
}
