import {ResultOnlyServiceV95} from "../../services/games/ResultOnlyServiceV95.js";
import {RESULT_ONLY_V95} from "../../locales/resultOnlyV95.js";
import {Permission} from "../../security/permissions.js";
import {DataStore} from "../../services/DataStore.js";
import {I18n} from "../../services/I18nService.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");};
const n=v=>v===""||v==null?null:Number(v);
/** No default score or fabricated period. The current authorized context is frozen at mount. */
export async function renderResultOnlyV95(root,{client,auth,scope,id=null,readOnly=false}){
 if(!root?.isConnected)return;
 const copy=RESULT_ONLY_V95[I18n.getLocale?.()]||RESULT_ONLY_V95.es,t=k=>esc(copy[k]),svc=new ResultOnlyServiceV95(client,auth);
 const back='<a href="#/games">'+t("back")+'</a>';
 const unavailable=()=>{if(root.isConnected)root.innerHTML='<section class="iq-pd-card"><p role="alert">'+t("unavailable")+'</p>'+back+'</section>';};
 let game=null;
 try{if(id)game=await svc.read(id);else if(!await svc.available()||!svc.permitted(Permission.CREATE_GAME,scope)||!svc.permitted(Permission.FINISH_GAME,scope))return unavailable();}catch{return unavailable();}
 if(!root.isConnected)return;
 if(game)scope={teamId:game.team_id,teamSeasonId:game.team_season_id,gameId:game.id};
 const writable=!readOnly&&(!game||game.edit_state==="OPEN"&&svc.permitted(Permission.EDIT_GAME,scope));
 const upgrade=writable&&game&&svc.permitted(Permission.EDIT_BOXSCORE,scope);
 const requestId=globalThis.crypto?.randomUUID?.();
 if(!game&&!requestId)return unavailable();
 const field=(key,type,value="",extra="")=>`<label>${t(key)}<input name="${key}" type="${type}" value="${esc(value)}" ${extra} ${writable?"":"disabled"} required></label>`;
 root.innerHTML=`<section class="v95-result-only"><h1>${t(game?"badge":"title")}</h1><p>${t("hint")}</p><p data-iq-state="pending">${t("missing")}</p><form data-result-form>${field("date","date",game?.date||today())}${field("opponent","text",game?.opponent||"",'maxlength="150"')}<label>${t("venue")}<select name="venue" ${writable?"":"disabled"}><option value="Local">${t("home")}</option><option value="Visitante" ${game?.venue==="Visitante"?"selected":""}>${t("away")}</option></select></label><div class="v95-result-grid">${field("ours","number",game?.team_score??"",'min="0" max="999" step="1"')}${field("theirs","number",game?.opponent_score??"",'min="0" max="999" step="1"')}</div>${writable?'<button type="submit">'+t("save")+'</button>':'<p>'+t("locked")+'</p>'}</form>${upgrade?`<details><summary>${t("promote")}</summary><p>${t("promoteHint")}</p><form data-result-promote><div data-periods></div><div class="v95-result-grid"><button type="button" data-add>${t("add")}</button><button type="button" data-remove>${t("remove")}</button></div><button type="submit">${t("convert")}</button></form></details>`:""}<p role="status" data-result-status></p>${back}</section>`;
 const status=root.querySelector("[data-result-status]"),form=root.querySelector("[data-result-form]");
 let busy=false;
 function contextStillCurrent(){return String(DataStore.getActiveTeamId?.())===String(scope.teamId)&&String(DataStore.getActiveTeamSeasonId?.(scope.teamId))===String(scope.teamSeasonId);}
 async function save(action){
  if(busy||!contextStillCurrent()||!root.isConnected)return;
  busy=true;root.querySelectorAll("button").forEach(b=>b.disabled=true);
  try{await action();if(!root.isConnected)return;await DataStore.init(scope.teamId,true);if(root.isConnected)window.location.hash="#/games";}
  catch{if(root.isConnected){status.textContent=copy.error;root.querySelectorAll("button").forEach(b=>b.disabled=false);}}finally{busy=false;}
 }
 form.addEventListener("submit",e=>{e.preventDefault();if(!writable)return;const f=new FormData(form),draft={date:f.get("date"),opponent:f.get("opponent"),venue:f.get("venue"),ours:n(f.get("ours")),theirs:n(f.get("theirs"))};void save(()=>game?svc.update(game,draft):svc.create(scope,draft,requestId));});
 const promotion=root.querySelector("[data-result-promote]");
 if(promotion){const host=promotion.querySelector("[data-periods]");const append=()=>{const i=host.children.length;if(i>=16)return;const row=document.createElement("fieldset");row.innerHTML=`<legend>${t(i<4?"quarter":"ot")} ${i<4?i+1:i-3}</legend><div class="v95-result-grid"><label>${t("ours")}<input type="number" name="pours" min="0" max="999" step="1" required></label><label>${t("theirs")}<input type="number" name="ptheirs" min="0" max="999" step="1" required></label></div>`;host.appendChild(row);};for(let i=0;i<4;i++)append();promotion.querySelector("[data-add]").onclick=append;promotion.querySelector("[data-remove]").onclick=()=>{if(host.children.length>4)host.lastElementChild.remove();};promotion.onsubmit=e=>{e.preventDefault();if(!confirm(copy.confirm))return;const rows=[...host.children].map(r=>({ours:n(r.querySelector("[name=pours]").value),theirs:n(r.querySelector("[name=ptheirs]").value)}));void save(()=>svc.promote(game,rows));};}
}
