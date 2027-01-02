/** Evidence-only presentation. Coach simulation uses explicit assumptions and
 * optional local snapshots; private audiences never receive team inputs. */
import {matchCopy} from "../../locales/matchIntelligenceV104.js";
import {scenarioReference,ownScenarioReference,simulateMatch,reviewScenario,personalMatchIntelligence} from "../../domain/stats/MatchIntelligenceV104.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,k=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[k]));
const style=`<style>.iq-match104{box-sizing:border-box;min-width:0;width:100%;max-width:100%;contain:inline-size;display:grid;grid-template-columns:minmax(0,1fr);gap:10px;border:1px solid #cbd5e1;border-radius:14px;padding:14px;background:var(--card-bg,#fff);color:var(--text-primary,#172033);overflow-wrap:anywhere}.iq-match104 *{box-sizing:border-box;min-width:0}.iq-match104 h2,.iq-match104 h3,.iq-match104 p{margin:0}.iq-match104 h2{font-size:19px}.iq-match104 h3{font-size:15px}.iq-match104 p,.iq-match104 small{font-size:13px;line-height:1.45}.iq-match104 .mi-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(135px,100%),1fr));gap:8px}.iq-match104 .mi-tile{padding:10px;border:1px solid #cbd5e1;border-radius:10px;display:grid;gap:4px}.iq-match104 .mi-tile strong{font-size:23px;font-variant-numeric:tabular-nums}.iq-match104 .mi-scroll{overflow:auto;contain:inline-size;width:100%;max-width:100%}.iq-match104 table{border-collapse:collapse;width:100%;font-size:12px}.iq-match104 th,.iq-match104 td{border-bottom:1px solid #cbd5e1;padding:6px;text-align:right}.iq-match104 th:first-child{text-align:left}.iq-match104 summary{cursor:pointer;min-height:44px;padding:10px 0;font-weight:700}.iq-match104 label{display:grid;gap:4px;font-size:13px}.iq-match104 input,.iq-match104 select,.iq-match104 button{font:inherit;min-height:44px;width:100%;max-width:100%;padding:7px;border:1px solid #94a3b8;border-radius:8px}.iq-match104 .mi-note{border-left:3px solid #0e7490;padding-left:9px}.iq-match104 [hidden]{display:none!important}.iq-match104 .mi-bars{display:grid;gap:5px}.iq-match104 .mi-track{height:8px;background:#dce4ef;border-radius:8px;overflow:hidden}.iq-match104 .mi-fill{height:100%;background:#2563eb}.iq-match104 .mi-fill.rival{background:#b45309}@media(max-width:600px){.iq-match104 .mi-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media print{.iq-match104{contain:none;border:0;padding:0;break-inside:avoid}.iq-match104 .mi-scroll{contain:none;overflow:visible}.iq-match104 details{display:block}.iq-match104 table{font-size:10px}}</style>`;
const f=(v,locale,d=1)=>Number.isFinite(v)?new Intl.NumberFormat(locale,{maximumFractionDigits:d}).format(v):matchCopy(locale).noData;
const tile=(k,v,l,s="",digits=1)=>`<div class="mi-tile"><small>${esc(k)}</small><strong>${esc(f(v,l,digits))}${Number.isFinite(v)?esc(s):""}</strong></div>`;
const table=(heads,rows)=>`<div class="mi-scroll"><table><thead><tr>${heads.map(x=>`<th scope="col">${esc(x)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((v,i)=>i===0?`<th scope="row">${esc(v)}</th>`:`<td>${esc(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const wrap=(body,profile)=>style+`<section class="iq-match104" data-match-intelligence="${profile}">${body}</section>`;
function evidence(model,locale,{print=false}={}){
 const c=matchCopy(locale),s=model.summary,fmt=v=>f(v,locale);
 const rows=model.rows.filter(r=>r.finished);
 const includeRival=s.rivalCount>0;
 const factorKeys=["efg","tov","orb","ftr"].filter(k=>Number.isFinite(s.ownFactors?.[k])||Number.isFinite(s.rivalFactors?.[k]));
 const factorTable=factorKeys.length?table(includeRival?[c.factors,c.own,c.rival]:[c.factorsOwn,c.own],factorKeys.map(k=>[c[k],fmt(s.ownFactors?.[k]),...(includeRival?[fmt(s.rivalFactors?.[k])]:[])])):"";
 const rec=s.recorded||{},recItems=[[c.recordedOwnOrb,rec.ownOrb,"%",rec.ownOrbCount],[c.recordedRivalOrb,rec.rivalOrb,"%",rec.rivalOrbCount],[c.recordedTov,rec.rivalTurnovers,"",rec.turnoverCount]].filter(([,v])=>Number.isFinite(v));
 const recorded=recItems.length?`<div class="mi-note"><h3>${esc(c.recordedTitle)}</h3><div class="mi-grid">${recItems.map(([label,value,suffix,n])=>tile(label+` · n=${n}`,value,locale,suffix)).join("")}</div><p>${esc(c.recordedNote)}</p></div>`:"";
 const proxyOnly=s.pairCount===0&&s.ownCount>0;
 const proxyDefense=s.rivalCount===0&&s.ownCount>0;
 const paceValue=s.pace40??s.ownPace40,netValue=s.net??s.netProxy;
 const metrics=[[s.pace40!==null?c.pace:c.paceProxy,paceValue],[c.ortg,s.ortg],[proxyDefense?c.defenseProxy:c.drtg,proxyDefense?s.defenseProxy:s.drtg],[s.net!==null?c.net:c.netProxy,netValue],[c.ppp,s.ortg===null?null:s.ortg/100,"",2]];
 if(s.pace40!==null)metrics.splice(1,0,[c.ownPace,s.ownPace40]);
 const metricTiles=metrics.filter(([,v])=>Number.isFinite(v)).map(([label,v,suffix="",digits=1])=>tile(label,v,locale,suffix,digits)).join("");
 const defenseOf=r=>proxyDefense?r.defenseProxy:r.drtg,netOf=r=>proxyOnly?r.netProxy:r.net;
 const paired=s.pairCount>0?["efg","tov","orb","ftr"].filter(k=>Number.isFinite(s.pairedOwnFactors?.[k])&&Number.isFinite(s.pairedRivalFactors?.[k])).map(k=>{
  const delta=s.pairedOwnFactors[k]-s.pairedRivalFactors[k];return `<li>${esc(c[k])}: ${esc(fmt(s.pairedOwnFactors[k]))} / ${esc(fmt(s.pairedRivalFactors[k]))} · Δ ${delta>0?"+":""}${esc(fmt(delta))}</li>`;
 }).join(""):"";
 const suggestions=[];
 if(s.pairCount&&Number.isFinite(s.pairedOwnFactors?.efg)&&Number.isFinite(s.pairedRivalFactors?.efg))suggestions.push(s.pairedOwnFactors.efg<s.pairedRivalFactors.efg?c.shotReview:c.shotKeep);
 if(s.pairCount&&Number.isFinite(s.pairedOwnFactors?.tov)&&Number.isFinite(s.pairedRivalFactors?.tov)&&s.pairedOwnFactors.tov>s.pairedRivalFactors.tov)suggestions.push(c.ballReview);
 if(s.pairCount&&Number.isFinite(s.pairedOwnFactors?.orb)&&Number.isFinite(s.pairedRivalFactors?.orb)&&s.pairedOwnFactors.orb<s.pairedRivalFactors.orb)suggestions.push(c.reboundReview);
 const recent=rows.filter(r=>r.ortg!==null||defenseOf(r)!==null).slice(-8),max=Math.max(1,...recent.flatMap(r=>[r.ortg??0,defenseOf(r)??0]));
 const bars=recent.length?`<div class="mi-bars">${recent.map(r=>`<div><small>${esc(r.date)} · ${esc(r.opponent)}: ${esc(fmt(r.ortg))} / ${esc(fmt(defenseOf(r)))}</small>${[r.ortg,defenseOf(r)].map((v,i)=>v===null?"":`<div class="mi-track" aria-hidden="true"><div class="mi-fill ${i?"rival":""}" style="width:${100*v/max}%"></div></div>`).join("")}</div>`).join("")}</div>`:"";
 const detail=table([c.date,c.opponent,c.score,c.ownPace,c.ortg,proxyDefense?c.defenseProxy:c.drtg,proxyOnly?c.netProxy:c.net],rows.map(r=>[r.date,r.opponent,`${fmt(r.points)}–${fmt(r.against)}`,fmt(r.ownPace40),fmt(r.ortg),fmt(defenseOf(r)),fmt(netOf(r))]));
 return `<h2>${esc(c.title)}</h2><p>${esc(c.coverage)}: ${esc(c.own)} ${s.ownCount}/${s.games} · ${esc(c.rival)} ${s.rivalCount}/${s.games} · ${esc(c.paired)} ${s.pairCount}/${s.games}</p><div class="mi-grid">${metricTiles}</div>${s.ownCount>s.pairCount?`<div class="mi-note"><h3>${esc(c.proxyTitle)}</h3>${!proxyDefense?`<div class="mi-grid">${tile(c.proxy,s.defenseProxy,locale)}</div>`:""}<p>${esc(c.proxyNote)}</p></div>`:""}${s.rivalCount<s.games?`<p class="mi-note">${esc(c.missingRival)}</p>`:""}${factorTable||`<p>${esc(c.noEvidence)}</p>`}${recorded}${proxyDefense&&recent.length?`<small>${esc(c.approxTrend)}</small>`:""}${bars}${paired?`<details ${print?"open":""}><summary>${esc(c.paired)} · n=${s.pairCount}</summary><ul>${paired}</ul></details>`:""}${suggestions.length?`<div class="mi-note"><h3>${esc(c.focus)}</h3><ul>${suggestions.map(v=>`<li>${esc(v)}</li>`).join("")}</ul></div>`:""}${print?detail:`<details><summary>${esc(c.details)}</summary>${detail}</details>`}<p class="mi-note">${esc(c.coachHint)}</p><small>${esc(c.method)}</small>`;
}
export function renderMatchReport(model,locale="es"){return wrap(evidence(model,locale,{print:true}),"report");}
export function renderTeamMatchIntelligence(model,locale="es",{coach=false}={}){
 if(!model)return "";
 const c=matchCopy(locale);
 const scenario=coach?`<details data-mi-simulator><summary>${esc(c.scenario)}</summary><div class="mi-grid"><label>${esc(c.target)}<select data-mi-target><option value="">${esc(c.manual)}</option>${model.rows.filter(r=>r.regulation!==null).map(r=>`<option value="${esc(r.id)}">${esc(r.date+" · "+r.opponent)}</option>`).join("")}</select></label><button type="button" data-mi-reference>${esc(c.reference)}</button><button type="button" data-mi-own-reference>${esc(c.ownReference)}</button></div><p data-mi-reference-status role="status">${esc(c.referenceNote)}</p><div class="mi-grid">${[["pace",c.paceInput,200],["attack",c.attack,300],["defense",c.defense,300]].map(([k,label,max])=>`<label>${esc(label)}<input type="number" step="0.1" min="${k==="pace"?1:0}" max="${max}" data-mi-input="${k}" inputmode="decimal" placeholder="N/D"></label>`).join("")}</div><div data-mi-output aria-live="polite"></div><p>${esc(c.hypothesis)}</p><button type="button" data-mi-save disabled>${esc(c.save)}</button><p data-mi-save-status role="status">${esc(c.local)}</p><div data-mi-review></div></details>`:"";
 return wrap(evidence(model,locale)+scenario,coach?"coach":"team");
}
export function bindMatchSimulator(root,model,{locale="es",storage=null,storageKey="",authorize=()=>false,verifyScheduled=async()=>false}={}){
 const section=root?.querySelector("[data-mi-simulator]");if(!section||!model)return;
 const c=matchCopy(locale),sel=section.querySelector("[data-mi-target]"),inputs=[...section.querySelectorAll("[data-mi-input]")],out=section.querySelector("[data-mi-output]"),save=section.querySelector("[data-mi-save]"),review=section.querySelector("[data-mi-review]"),status=section.querySelector("[data-mi-save-status]"),refStatus=section.querySelector("[data-mi-reference-status]");
 const target=()=>model.rows.find(r=>r.id===sel.value),key=()=>storageKey&&sel.value?storageKey+":"+encodeURIComponent(sel.value):"";
 const load=()=>{try{if(!authorize()||!key()||!storage)return null;const x=JSON.parse(storage.getItem(key())||"null");return x?.version===1&&simulateMatch(x)?x:null;}catch{return null;}};
 const savedReview=()=>{const x=load(),g=target();if(!x||!g){review.innerHTML="";return;}const r=reviewScenario(x,g);review.innerHTML=`<h3>${esc(c.savedBefore)} · ${esc(String(x.date??"").slice(0,16).replace("T"," "))}</h3><small>${esc(x.source==="own"?c.ownReference:x.source==="cross"?c.reference:c.manual)}</small><div class="mi-grid">${tile(c.total,simulateMatch(x).total,locale)}${tile(c.paceInput,x.pace,locale)}${tile(c.attack,x.attack,locale)}${tile(c.defense,x.defense,locale)}</div>${g.finished?`<h3>${esc(c.review)}</h3>${r?`<div class="mi-grid">${tile(c.actual,r.actualTotal,locale)}${tile(c.error,r.error,locale)}${tile(c.paceEffect,r.paceEffect,locale)}${tile(c.effEffect,r.efficiencyEffect,locale)}</div>`:`<p>${esc(c.notReview)}</p>`}`:""}`;};
 const paint=()=>{if(!authorize()){out.textContent=c.noEvidence;save.disabled=true;return;}const sim=simulateMatch(Object.fromEntries(inputs.map(e=>[e.dataset.miInput,e.value])));save.disabled=!(sim&&target()?.scheduled&&storage&&key());out.innerHTML=sim?`<div class="mi-grid">${tile(c.own,sim.points,locale)}${tile(c.rival,sim.against,locale)}${tile(c.total,sim.total,locale)}${tile(c.margin,sim.margin,locale)}</div><p>${esc(c.sensitivity)}: ${esc(f(Math.max(0,sim.pace-3)*(sim.attack+sim.defense)/100,locale))} – ${esc(f((sim.pace+3)*(sim.attack+sim.defense)/100,locale))}</p>`:`<p>${esc(c.unavailable)}</p>`;};
 let assumption="manual";
 const reset=()=>{assumption="manual";inputs.forEach(e=>e.value="");refStatus.textContent=c.referenceNote;status.textContent=c.local;paint();savedReview();};
 sel.addEventListener("change",reset);inputs.forEach(e=>e.addEventListener("input",()=>{assumption="manual";paint();}));
 section.querySelector("[data-mi-reference]").addEventListener("click",()=>{const ref=authorize()?scenarioReference(model,sel.value):null;if(!ref||ref.pace===null){refStatus.textContent=c.unavailable;return;}inputs.forEach(e=>e.value=ref[e.dataset.miInput].toFixed(1));assumption="cross";refStatus.textContent=c.referenceNote+" · n="+ref.ownCount+"/"+ref.opponentCount;paint();});
 section.querySelector("[data-mi-own-reference]").addEventListener("click",()=>{
  const ref=authorize()?ownScenarioReference(model,sel.value):null;
  if(!ref){refStatus.textContent=c.unavailable;return;}
  inputs.forEach(e=>e.value=ref[e.dataset.miInput].toFixed(1));assumption="own";refStatus.textContent=c.ownReferenceNote+" · n="+ref.ownCount;paint();
 });
 save.addEventListener("click",async()=>{
  if(!authorize()||!target()?.scheduled||!key()||!storage)return;
  const gameId=sel.value,storageId=key(),source=assumption,sim=simulateMatch(Object.fromEntries(inputs.map(e=>[e.dataset.miInput,e.value])));
  if(!sim)return;save.disabled=true;
  try{
   if(!await verifyScheduled(gameId)||!authorize()||sel.value!==gameId||key()!==storageId)throw Error("SCOPE_CHANGED");
   storage.setItem(storageId,JSON.stringify({version:1,date:new Date().toISOString(),source,pace:sim.pace,attack:sim.attack,defense:sim.defense}));status.textContent=c.saved;savedReview();
  }catch{status.textContent=c.noStorage;}finally{paint();}
 });
 reset();
}
export function renderPersonalMatchIntelligence(snapshot,selection,locale="es",{family=false}={}){
 return renderPersonalModel(personalMatchIntelligence(snapshot,selection),locale,family);
}
function renderPersonalModel(m,locale,family){
 const c=matchCopy(locale);
 if(!m)return "";
 const enough=m.games>=3&&m.attempts>=15;
 const metrics=family?[tile(c.efg,m.efg,locale,"%"),tile(c.attempts,m.attempts,locale)]:[tile(c.points40,m.points40,locale),tile(c.efg,m.efg,locale,"%"),tile(c.ts,m.ts,locale,"%"),tile(c.tov,m.turnoverRate,locale,"%"),tile(c.actions40,m.actions40,locale),tile(c.attempts,m.attempts,locale)];
 return wrap(`<h2>${esc(family?c.family:c.personal)}</h2><div class="mi-grid">${metrics.join("")}</div><p>${esc(family?c.familyNote:c.personalNote)}</p>${m.trend?`<p><strong>${esc(c.trend)}:</strong> ${esc(f(m.trend.before,locale))}% → ${esc(f(m.trend.after,locale))}% · ${esc(m.trend.change>0?c.trendUp:m.trend.change<0?c.trendDown:c.trendFlat)}</p>`:`<small>${esc(enough?c.unknown:c.small)}</small>`}<p class="mi-note">${esc(family?c.familyAction:c.playerAction)}</p><small>${esc(c.privateNote)}</small>`,family?"family":"player");
}
