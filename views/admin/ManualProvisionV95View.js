import {LICENSE_ADMIN_V95} from "../../locales/licenseAdminV95.js";
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export async function mountManualProvisionV95(root,{service,locale="es",translate=k=>k,onGranted=()=>{}}={}){
 if(!root?.isConnected)return;
 const copy=LICENSE_ADMIN_V95[locale]||LICENSE_ADMIN_V95.es,t=k=>esc(copy[k]||k),product=k=>esc(translate(PACKAGE_NAVIGATION.find(p=>p.id===k)?.titleKey||k));
 let page=0,seq=0,busy=false;
 root.innerHTML=`<article class="biz-card"><h2>${t("provisionTitle")}</h2><p>${t("provisionHint")}</p><p role="status" data-status></p><div data-content></div></article>`;
 const host=root.querySelector("[data-content]"),status=root.querySelector("[data-status]");
 async function load(){const ticket=++seq;host.replaceChildren();try{const result=await service.candidates(page);if(ticket!==seq||!root.isConnected)return;host.innerHTML=`<form style="display:grid;gap:8px"><label>${t("chooseCandidate")}<select name="candidate" required><option value="">${t("choose")}</option>${result.rows.map((r,i)=>`<option value="${i}" ${r.already_provisioned?"disabled":""}>${esc(r.user_label)} · ${esc(r.subject_label)} · ${product(r.product_id)}${r.already_provisioned?" · "+t("alreadyProvisioned"):""}</option>`).join("")}</select></label><label>${t("until")}<input name="until" type="datetime-local" required></label><label>${t("reason")}<input name="why" minlength="3" maxlength="500" required></label><button>${t("provision")}</button></form><div style="display:flex;gap:8px"><button type="button" data-prev ${page===0?"disabled":""}>${t("prev")}</button><button type="button" data-next ${result.more?"":"disabled"}>${t("next")}</button></div>`;
 host.querySelector("[data-prev]").onclick=()=>{if(!busy&&page>0){page--;void load();}};host.querySelector("[data-next]").onclick=()=>{if(!busy&&result.more){page++;void load();}};
 host.querySelector("form").onsubmit=async e=>{e.preventDefault();e.stopPropagation();if(busy)return;const f=new FormData(e.target),ix=String(f.get("candidate")||""),candidate=ix===""?null:result.rows[Number(ix)];if(!candidate||candidate.already_provisioned||!confirm(copy.confirmAction))return;busy=true;host.querySelectorAll("input,button,select").forEach(el=>el.disabled=true);try{await service.provision({candidate,until:f.get("until"),why:f.get("why")});status.textContent=copy.provisionOk;await onGranted();}catch{status.textContent=copy.failed;}finally{busy=false;if(root.isConnected)await load();}};
 }catch{if(ticket===seq)status.textContent=copy.unavailable;}}
 await load();
}
