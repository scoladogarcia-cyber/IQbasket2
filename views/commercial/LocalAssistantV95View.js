import {localQuestionIntentV95,localAnswerV95} from "../../domain/commercial/LocalAssistantV95.js";
import {LOCAL_ASSISTANT_V95} from "../../locales/localAssistantV95.js";
import {ESSENTIAL_GUIDE_V95} from "../../locales/essentialGuideV95.js";
import {essentialCopy} from "./EssentialDashboardV95View.js";
import {guidePeriodV95} from "../../domain/commercial/PeriodGuideV95.js";
import {essentialDashboard,essentialIndividual} from "../../domain/commercial/EssentialDashboardV95.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const sessions=new WeakMap();
/** Build report and answers from the same authorized projection, no global cache. */
export function bindLocalAssistantV95(root,profile,data,{locale="es",individual=false,label=k=>k,scopeLabel="",canExport=()=>false}={}){
 if(!root?.isConnected||!data||data.empty)return;
 const copy=LOCAL_ASSISTANT_V95[locale]||LOCAL_ASSISTANT_V95.es,guide=ESSENTIAL_GUIDE_V95[locale]||ESSENTIAL_GUIDE_V95.es,base=essentialCopy(locale),fmt=new Intl.NumberFormat(locale,{maximumFractionDigits:1});
 const evidence={...(individual?essentialIndividual(data):essentialDashboard(profile,data)),...guidePeriodV95(profile,data,{individual})};
 const token={};sessions.set(root,token);
 const active=()=>root.isConnected&&sessions.get(root)===token;
 const fact=f=>(guide[f.key]||base[f.key]||copy.noEvidence).replace(/\{(\d+)\}/g,(_,i)=>typeof f.values[Number(i)]==="number"?fmt.format(f.values[Number(i)]):String(f.values[Number(i)]??""));
 const card=c=>label(c.key)+": "+(c.value===null?copy.noEvidence:fmt.format(c.value)+c.suffix);
 const list=a=>a.length?"<ul>"+a.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul>":"<p>"+esc(copy.noEvidence)+"</p>";
 const answer=key=>{const a=localAnswerV95(key,evidence);return a?list([...a.cards.map(card),...a.facts.map(fact),...(a.action?[guide[a.action]]:[])]):"<p>"+esc(copy.unsupported)+"</p>";};
 root.innerHTML=`<section class="iq-pd-card v95-local-assistant"><h2>${esc(copy.title)}</h2><p>${esc(copy.hint)}</p><div class="v95-quick-actions">${["metrics","trend","review","action"].map(k=>`<button type="button" data-local-intent="${k}">${esc(copy[k])}</button>`).join("")}</div><form data-local-question><label>${esc(copy.question)}<input name="question" maxlength="300" required></label><button>${esc(copy.send)}</button></form><div role="status" aria-live="polite" data-local-answer></div><div data-local-report></div></section>`;
 const reply=root.querySelector("[data-local-answer]");
 const respond=(key,question)=>{if(!active())return;reply.innerHTML=`<p><strong>${esc(question||copy[key]||copy.question)}</strong></p>`+answer(key);};
 root.querySelectorAll("[data-local-intent]").forEach(b=>b.onclick=()=>respond(b.dataset.localIntent));
 root.querySelector("[data-local-question]").onsubmit=e=>{e.preventDefault();const q=String(new FormData(e.target).get("question")||"").trim();respond(localQuestionIntentV95(q),q);};
 // Export is opt-in and independently rechecked at the moment of export.
 // No report is sent or retained on a server.
 const report=root.querySelector("[data-local-report]");
 if(canExport()){
  report.innerHTML=`<details><summary>${esc(copy.report)}</summary><p>${esc(copy.reportHint)}</p><button type="button" data-print-period>${esc(copy.print)}</button></details>`;
  report.querySelector("button").onclick=()=>{
   if(!active()||!canExport()){reply.textContent=copy.exportDenied;return;}
   const doc=window.open("","_blank");
   if(!doc)return;
   try{doc.opener=null;doc.document.write(`<!doctype html><html lang="${esc(locale)}"><head><meta charset="utf-8"><title>${esc(copy.reportTitle)}</title><style>body{font:15px system-ui;color:#17233c;max-width:760px;margin:40px auto;padding:24px}h1{font-size:25px}h2{font-size:18px}li{margin:8px 0}@media print{body{margin:0}}</style></head><body><h1>IQBasquet · ${esc(copy.reportTitle)}</h1><p>${esc(scopeLabel)}</p><p>${esc(copy.reportHint)}</p><h2>${esc(copy.metrics)}</h2>${list(evidence.cards.map(card))}<h2>${esc(copy.trend)}</h2>${list(evidence.facts.map(fact))}<h2>${esc(copy.review)}</h2>${list(evidence.review.map(fact))}<h2>${esc(copy.action)}</h2>${list(evidence.action?[guide[evidence.action]]:[])}</body></html>`);doc.document.close();doc.focus();doc.print();}catch{doc.close();}
  };
 }
}
