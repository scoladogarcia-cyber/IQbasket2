/** Own-player inbox. Server returns only requests for the authenticated player's verified identity.
 * No coach scores are included in the self-assessment payload. */
import {UnifiedTrainingService} from "../../services/player360/UnifiedTrainingService.js";
import {I18n} from "../../services/I18nService.js";
import {unifiedTrainingV93 as messages} from "../../locales/unifiedTrainingV93.js";
const dimensions=["QUALITY","GENERAL_PHYSICAL","STRENGTH","SPEED","MOTOR_COORDINATION","MENTAL_READINESS","CONFIDENCE","ENERGY","MOTIVATION"];
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export async function mountTrainingSelfFeedback(container,client,auth){
 if(!container?.isConnected||auth.getAuthenticatedRole?.()!=="JUGADOR")return;
 const service=new UnifiedTrainingService(client);
 const root=document.createElement("section");
 root.className="iq-v93-self";container.prepend(root);
 const copy=messages[I18n.getLocale?.()]||messages.es,t=k=>esc(copy[k]||k);
 let sessions=[],selected=null,scores={},notes="",error="",busy=false;
 const paint=()=>{
  if(!root.isConnected)return;
  const today=new Date(),date=[today.getFullYear(),String(today.getMonth()+1).padStart(2,"0"),String(today.getDate()).padStart(2,"0")].join("-");
  const pending=sessions.filter(s=>!s.submitted_at),current=sessions.find(s=>s.participant_id===selected);
  root.innerHTML=`<style>.iq-v93-self{display:grid;gap:10px;padding:16px;border:1px solid #d6cce8;background:#fff;color:#172033;border-radius:14px;margin:12px 0;min-width:0}.iq-v93-self *{box-sizing:border-box;min-width:0}.iq-v93-self h2{margin:0;font-size:20px}.iq-v93-self label{display:block;margin:8px 0}.iq-v93-self textarea,.iq-v93-self button,.iq-v93-self select{min-height:44px;padding:8px;border:1px solid #bcb2cf;border-radius:8px;width:100%;font:inherit;background:white;color:#392267}.iq-v93-self button[aria-pressed=true],.iq-v93-self button[data-submit]{background:#593592;color:white}.iq-v93-self button:disabled{opacity:.5}.iq-v93-self .scores{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}</style>
  <h2>${t("assessment")}</h2><strong>${pending.length} · ${t("pending")}</strong>
  ${error?`<p role="status">${esc(error)}</p>`:""}
  ${sessions.length?`<select aria-label="${t("title")}" data-select>${sessions.map(s=>`<option value="${esc(s.participant_id)}" ${selected===s.participant_id?"selected":""}>${esc(s.date)} · ${esc(s.title)} · ${t(s.submitted_at?"evaluated":"pending")}</option>`).join("")}</select>`:`<p>${t("noRecords")}</p>`}
  ${current?`<div><strong>${esc(current.title)}</strong><p>${esc(current.date)} · ${t(current.kind||"unspecified")}</p></div>${current.date>date?`<p>${t("future")}</p>`:dimensions.map(k=>`<div><label>${t(k)}</label><div class="scores">${[1,2,3,4,5].map(n=>`<button type="button" data-score="${k}:${n}" aria-pressed="${scores[k]===n}">${n}</button>`).join("")}</div></div>`).join("")+`<label>${t("sessionNotes")}</label><textarea data-notes maxlength="4000" rows="3">${esc(notes)}</textarea><button type="button" data-submit ${busy||!Object.values(scores).some(v=>v!=null)?"disabled":""}>${t("submit")}</button>`}`:""}`;
  root.querySelector("[data-select]")?.addEventListener("change",e=>{choose(e.target.value);paint();});
  root.querySelector("[data-notes]")?.addEventListener("input",e=>{notes=e.target.value;});
  root.querySelectorAll("[data-score]").forEach(b=>b.addEventListener("click",()=>{const [k,v]=b.dataset.score.split(":");scores[k]=scores[k]===Number(v)?null:Number(v);paint();}));
  root.querySelector("[data-submit]")?.addEventListener("click",async()=>{if(busy)return;busy=true;paint();try{await service.selfSubmit(selected,Object.fromEntries(Object.entries(scores).filter(([,v])=>v!=null)),notes);sessions=await service.selfList();choose(sessions.find(s=>!s.submitted_at)?.participant_id||selected);error=copy.saved;}catch{error=copy.error;}finally{busy=false;paint();}});
 };
 const choose=id=>{selected=id;const s=sessions.find(s=>s.participant_id===id);scores={...(s?.scores||{})};notes=s?.notes||"";};
 try{sessions=await service.selfList();if(!Array.isArray(sessions))sessions=[];if(!root.isConnected)return;if(!sessions.length){root.remove();return;}choose(sessions.find(s=>!s.submitted_at)?.participant_id||sessions[0]?.participant_id);paint();}catch{error=copy.error;paint();}
}
