/** Shared accessible presentation. All calculations are provided by BenchmarkEngine. */
import {familyCopy,familyMetricExplanation} from "../../locales/familyDashboardV103.js";
import { BENCHMARK_METRICS, benchmarkParticipation, median, aggregatePlayerStats, eligible, buildSelfBenchmark } from "../../domain/stats/BenchmarkEngine.js";
import { PLAYER_INTELLIGENCE_LOCALES } from "../../locales/playerIntelligence.js";
export const escape=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export const copyFor=locale=>PLAYER_INTELLIGENCE_LOCALES[locale]||PLAYER_INTELLIGENCE_LOCALES.es;
const fmt=(locale,v)=>Number.isFinite(v)?new Intl.NumberFormat(locale,{maximumFractionDigits:1}).format(v):"N/D";
export const intelligenceStyles=`<style>
.iq-intel{display:grid;gap:14px;min-width:0;max-width:100%;color:#0f172a}.iq-intel>*,.iq-intel-card>*{min-width:0;max-width:100%}.iq-intel h2,.iq-intel h3,.iq-intel h4,.iq-intel p{margin:0}.iq-intel h2{font-size:20px}.iq-intel h3{font-size:16px}.iq-intel h4{font-size:14px}.iq-intel p,.iq-intel small{font-size:13px;color:#475569;line-height:1.55}.iq-intel-card{background:#fff;border:1px solid #d5deeb;border-radius:12px;padding:14px;display:grid;gap:10px;min-width:0}.iq-intel-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,290px),1fr));gap:10px;min-width:0}.iq-intel-row{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px}.iq-intel-value{font-size:22px;font-weight:800}.iq-intel-pill{background:#e8eefb;color:#25436a;font-weight:750;border-radius:8px;padding:5px 8px;font-size:13px}.iq-intel-pill.high{background:#def6e8;color:#14633a}.iq-intel-pill.low{background:#fff1dc;color:#874800}.iq-intel figure{margin:0;min-width:0}.iq-intel svg{width:100%;height:auto;display:block;max-height:300px}.iq-intel-legend{display:flex;flex-wrap:wrap;gap:12px;font-size:12px;color:#334155}.iq-intel-legend i{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px}.iq-intel-filters{display:flex;flex-wrap:wrap;align-items:end;gap:9px}.iq-intel label{display:grid;gap:4px;flex:1 1 130px;min-width:0;font-size:13px}.iq-intel select,.iq-intel input,.iq-intel button{min-height:44px;max-width:100%;min-width:0;border:1px solid #9cacc1;border-radius:8px;background:#fff;color:#0f172a;padding:8px;font:inherit}.iq-intel button{cursor:pointer;background:#244571;color:white;font-weight:700}.iq-intel button:focus-visible,.iq-intel select:focus-visible,.iq-intel input:focus-visible{outline:3px solid #2563eb;outline-offset:2px}.iq-intel-table{max-width:100%;overflow:auto}.iq-intel table{border-collapse:collapse;width:100%;font-size:13px}.iq-intel td,.iq-intel th{padding:9px;text-align:right;border-bottom:1px solid #e2e8f0;white-space:nowrap}.iq-intel th:first-child{text-align:left}.iq-intel summary{cursor:pointer;font-weight:700}.iq-intel .iq-intel-insights{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px}.iq-intel strong{overflow-wrap:anywhere}
</style>`;
const text=(v)=>escape(v);
function table(headers,rows){
 return `<div class="iq-intel-table"><table><thead><tr>${headers.map(h=>`<th scope="col">${text(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((v,i)=>i===0?`<th scope="row">${text(v)}</th>`:`<td>${text(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
export function renderDistribution(metric,locale,{personal=false}={}){
 const c=copyFor(locale), f=v=>fmt(locale,v);
 if(metric.status!=="READY"||!Number.isFinite(metric.targetRaw)||!metric.distribution.length)return `<p>${text(metric.status==="SMALL_TEAM_SAMPLE"?c.small:c.missing)}${metric.status==="SMALL_TEAM_SAMPLE"?" (n = "+metric.sampleSize+")":""}</p>`;
 const points=[...metric.distribution,metric.targetRaw];
 const min=Math.min(...points,0),max=Math.max(...points,1),x=v=>16+288*(v-min)/(max-min);
 const lanes=[];
 const dots=metric.distribution.map(v=>{
   const px=x(v),lane=lanes.findIndex(last=>px-last>=9),j=lane<0?lanes.length:lane;lanes[j]=px;
   return `<circle cx="${px}" cy="${10+j*10}" r="3.5" fill="#477fb6" opacity=".8"/>`;
 }).join("");
 const plotHeight=Math.max(59,lanes.length*10+12),axisY=plotHeight+4;
 const ticks=Array.from({length:5},(_,i)=>min+(max-min)*i/4);
 return `<figure><svg viewBox="0 0 320 ${axisY+27}" role="img" aria-label="${text(c[metric.code])}: ${text(c.player)} ${f(metric.value)}, ${text(c.median)} ${f(metric.median)}, ${personal?"":("P"+metric.percentile+", ")}n=${metric.sampleSize}"><rect x="12" y="2" width="296" height="${plotHeight}" rx="8" fill="#eef3f8"/><line x1="${x(metric.median)}" x2="${x(metric.median)}" y1="3" y2="${axisY-1}" stroke="#64748b" stroke-dasharray="3 3"/>${dots}<circle cx="${x(metric.targetRaw)}" cy="${plotHeight/2}" r="7" stroke="#fff" stroke-width="2" fill="#c36b12"/><line x1="16" x2="304" y1="${axisY}" y2="${axisY}" stroke="#a9b5c5"/>${ticks.map((v,i)=>`<text x="${x(v)}" y="${axisY+16}" fill="#334155" font-size="9" text-anchor="${i===0?"start":i===4?"end":"middle"}">${f(v)}</text>`).join("")}</svg><figcaption class="iq-intel-row"><small>${text(c.median)}: ${f(metric.median)}</small><small>n = ${metric.sampleSize}</small></figcaption></figure>`;
}
function line(series,locale,{percentile=false,label=""}={}){
 const c=copyFor(locale),valid=series.filter(p=>Number.isFinite(p.value));
 if(!valid.length)return `<p>${text(c.noTrend)}</p>`;
 const min=percentile?0:Math.min(0,...valid.map(p=>p.value)),max=percentile?100:Math.max(1,...valid.map(p=>p.value));
 const x=i=>36+(series.length===1?138:276*i/(series.length-1)),y=v=>128-112*(v-min)/(max-min);
 let path="",gap=true;
 const points=series.map((p,i)=>{
   if(!Number.isFinite(p.value)){gap=true;return "";}
   path+=(gap?"M":"L")+x(i)+" "+y(p.value)+" ";gap=false;
   return `<circle cx="${x(i)}" cy="${y(p.value)}" r="3.5" fill="#244571"><title>${text(p.month)} · ${fmt(locale,p.value)}</title></circle>`;
 }).join("");
 return `<figure><svg viewBox="0 0 330 155" role="img" aria-label="${text(label)}">${Array.from({length:5},(_,i)=>min+(max-min)*i/4).map(v=>`<line x1="36" x2="312" y1="${y(v)}" y2="${y(v)}" stroke="#d7e0eb"/><text x="31" y="${y(v)+3}" text-anchor="end" font-size="9" fill="#334155">${fmt(locale,v)}</text>`).join("")}<path d="${path}" fill="none" stroke="#244571" stroke-width="2.5"/>${points}<text x="36" y="145" font-size="9" fill="#334155">${text(series[0].month)}</text><text x="312" y="145" font-size="9" text-anchor="end" fill="#334155">${series.length>1?text(series.at(-1).month):""}</text></svg><details><summary>${text(c.data)}</summary>${table(["",label],series.map(p=>[p.month,fmt(locale,p.value)+(percentile&&Number.isFinite(p.value)?" P · n="+p.sampleSize:"")]))}</details></figure>`;
}
export function renderSelfTable(metrics,locale){
 const c=copyFor(locale),f=v=>fmt(locale,v);
 return table([c.metric,c.early,c.recent,c.change],metrics.map(m=>[c[m.code],f(m.early),f(m.recent),Number.isFinite(m.change)?(m.change>0?"+":"")+f(m.change):"N/D"]));
}
/** Percentile radar uses real, eligible metrics only. A missing axis cannot be imputed. */
function radar(metrics,locale){
 const c=copyFor(locale),codes=["PTS_PER40","EFG_PCT","REB_PER40","STL_PER40","AST_PER40","TOV_PER40"];
 const axes=codes.map(code=>metrics.find(m=>m.code===code));
 if(!axes.every(m=>Number.isFinite(m?.percentile)))return `<p>${text(c.noTrend)}</p>`;
 const xy=(i,r)=>[160+80*r*Math.sin(i*Math.PI/3),123-80*r*Math.cos(i*Math.PI/3)];
 const polygon=rs=>rs.map((r,i)=>xy(i,r).join(",")).join(" ");
 const labels=["PTS","eFG%","REB","STL","AST","TOV"];
 return `<figure><svg viewBox="0 0 320 248" role="img" aria-label="${text(c.radar)} · ${axes.map(m=>text(c[m.code])+" P"+m.percentile).join(", ")}">${[.25,.5,.75,1].map(r=>`<polygon points="${polygon(Array(6).fill(r))}" fill="none" stroke="${r===.5?"#64748b":"#c3cfde"}" ${r===.5?'stroke-dasharray="4 3"':""}/>`).join("")}${axes.map((m,i)=>{const [x,y]=xy(i,1);return `<line x1="160" y1="123" x2="${x}" y2="${y}" stroke="#d7e0eb"/>`;}).join("")}<polygon points="${polygon(axes.map(m=>m.percentile/100))}" fill="#477fb6" fill-opacity=".2" stroke="#244571" stroke-width="2"/>${axes.map((m,i)=>{const [px,py]=xy(i,m.percentile/100),[x,y]=xy(i,1.35);return `<circle cx="${px}" cy="${py}" r="3.5" fill="#244571"/><text x="${x}" y="${y}" font-size="10" text-anchor="middle" fill="#334155">${labels[i]}</text><text x="${x}" y="${y+12}" font-size="10" font-weight="700" text-anchor="middle" fill="#334155">P${m.percentile}</text>`;}).join("")}</svg><figcaption class="iq-intel-legend"><span><i style="background:#477fb6"></i>${text(c.player)}</span><span>P50 ┄</span></figcaption></figure>`;
}
export function renderTeamIntelligence(d,locale,state={}){
 const c=copyFor(locale),f=v=>fmt(locale,v),metrics=d.teamBenchmark.metrics;
 const filtered=state.metric&&state.metric!=="all"?metrics.filter(m=>m.code===state.metric):metrics;
 const trendCode=state.metric==="all"||!state.metric?"PTS_PER40":state.metric;
 const insights=(min,max)=>metrics.filter(m=>Number.isFinite(m.percentile)&&m.percentile>=min&&m.percentile<=max).map(m=>`${text(c[m.code])} (P${m.percentile})`).join(" · ")||text(c.none);
 return `<div class="iq-intel-card"><div class="iq-intel-row"><span>${text(c.gameCount)}: <strong>${d.gamesCount}</strong></span><span>${text(c.ownGames)}: <strong>${f(d.teamBenchmark.totals?.games)}</strong></span><span>${text(c.minutes)}: <strong>${f(d.teamBenchmark.totals?.minutes)}</strong></span></div><div class="iq-intel-legend"><span><i style="background:#c36b12"></i>${text(c.player)}</span><span><i style="background:#477fb6"></i>${text(c.peers)}</span><span>${text(c.median)} ┄</span></div></div>
 <div class="iq-intel-grid">${filtered.map(m=>`<article class="iq-intel-card"><h4>${text(c[m.code])}</h4><div class="iq-intel-row"><strong class="iq-intel-value">${f(m.value)}${Number.isFinite(m.value)&&m.code.endsWith("_PCT")?"%":""}</strong>${Number.isFinite(m.percentile)?`<span class="iq-intel-pill ${m.percentile>=75?"high":m.percentile<=25?"low":""}" aria-label="${text(c.percentile)}">P${m.percentile}</span>`:""}</div>${renderDistribution(m,locale)}</article>`).join("")}</div>
 <section class="iq-intel-card"><h3>${text(c.trend)} · ${text(c[trendCode])}</h3>${line(d.trend.map(p=>({month:p.month,value:p.metrics.find(m=>m.code===trendCode)?.percentile,sampleSize:p.metrics.find(m=>m.code===trendCode)?.sampleSize})),locale,{percentile:true,label:c[trendCode]})}</section>
 <details class="iq-intel-card"><summary>${text(c.radar)}</summary>${radar(metrics,locale)}</details>
 <section class="iq-intel-card"><h3>${text(c.insights)}</h3><div class="iq-intel-insights"><div><strong>${text(c.high)}</strong><p>${insights(75,100)}</p></div><div><strong>${text(c.low)}</strong><p>${insights(0,25)}</p></div></div><p>${text(c.caution)}</p></section>
 <details class="iq-intel-card"><summary>${text(c.self)}</summary>${renderSelfTable(d.selfBenchmark,locale)}</details>
 <details class="iq-intel-card"><summary>${text(c.network)}</summary>${d.network.some(n=>Number.isFinite(n.percentile))?table([c.metric,c.player,c.percentile,c.sample],d.network.filter(n=>Number.isFinite(n.percentile)).map(n=>[c[n.metric_code],f(n.value),"≈ P"+n.percentile,n.sample_size])):`<p>${text(c.networkEmpty)}</p>`}<p>${text(c.networkNote)}</p></details><p>${text(c.note)}</p>`;
}
/** Own history is already server-authorized by iq_v94_individual_progress.
 * No request to or joining with other player data. */
export function mountPersonalIntelligence(root,rows,locale="es",{family=false}={}){
 if(!root)return;
 const c=copyFor(locale), ordered=rows.filter(benchmarkParticipation).sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.game_id).localeCompare(String(b.game_id)));
 const split=Math.floor(ordered.length/2),metrics=buildSelfBenchmark({earlyStats:ordered.slice(0,split),recentStats:ordered.slice(split)});
 const agg=aggregatePlayerStats(ordered),months=[...new Set(ordered.map(r=>String(r.date||"").slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort();
 const aggregates=months.map(month=>aggregatePlayerStats(ordered.filter(r=>String(r.date||"").slice(0,7)<=month)));
 root.innerHTML=intelligenceStyles+`<section class="iq-intel iq-intel-card"><h3>${text(family?familyCopy(locale).intelligence:c.title)}</h3><p>${text(family?familyCopy(locale).intelIntro:c.selfScope)}</p><div class="iq-intel-row"><span>${text(c.ownGames)}: <strong>${fmt(locale,agg.totals.games)}</strong></span><span>${text(c.minutes)}: <strong>${fmt(locale,agg.totals.minutes)}</strong></span></div><label>${text(c.metric)}<select data-personal-intel-metric>${BENCHMARK_METRICS.map(m=>`<option value="${m.code}">${text(c[m.code])}</option>`).join("")}</select></label><div data-personal-intel-plot></div>${family?"":`<details><summary>${text(c.self)}</summary>${renderSelfTable(metrics,locale)}</details>`}<p>${text(c.note)}</p></section>`;
 const select=root.querySelector("[data-personal-intel-metric]"),plot=root.querySelector("[data-personal-intel-plot]");
 const paint=()=>{const m=BENCHMARK_METRICS.find(m=>m.code===select.value)||BENCHMARK_METRICS[0];
 const individualGames=ordered.map(r=>aggregatePlayerStats([r])).filter(a=>eligible({...m,minGames:1,minMinutes:m.minMinutes?10:0,minAttempts:m.minAttempts?3:0,minThreeAttempts:m.minThreeAttempts?3:0},a)).map(a=>a.values[m.code]);
 const ownDistribution=eligible(m,agg)&&individualGames.length>=5?renderDistribution({...m,status:"READY",value:agg.values[m.code],targetRaw:agg.values[m.code],distribution:individualGames.sort((a,b)=>a-b),median:median(individualGames),sampleSize:individualGames.length},locale,{personal:true}):`<p>${text(c.noTrend)}</p>`;
 plot.innerHTML=`<div class="iq-intel-row"><h4>${text(c.personalDistribution)}</h4><strong class="iq-intel-value">${eligible(m,agg)?fmt(locale,agg.values[m.code]):"N/D"}${m.code.endsWith("_PCT")&&eligible(m,agg)?"%":""}</strong></div><p>${text(c.personalDots)}</p>${family?`<p>${text(familyMetricExplanation(m.code,locale))}</p>`:""}`+ownDistribution+`<h4>${text(c.personalTrend)}</h4>`+line(months.map((month,i)=>({month,value:eligible(m,aggregates[i])?aggregates[i].values[m.code]:null})),locale,{label:c[m.code]});};
 select.addEventListener("change",paint);paint();
}
