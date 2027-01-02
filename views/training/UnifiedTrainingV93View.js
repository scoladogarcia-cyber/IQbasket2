/** Approved single training form. Existing TrainingView supplies authorized history,
 * guest directory, external development and export/import infrastructure. */
import {TrainingView} from "../TrainingView.js";
import {Permission} from "../../security/PermissionService.js";
import {I18n} from "../../services/I18nService.js";
import {UnifiedTrainingService} from "../../services/player360/UnifiedTrainingService.js";
import {unifiedDraft,trainingPayload,pageOf} from "../../domain/player360/UnifiedTrainingV93.js";
import {TRAINING_DEVELOPMENT_TYPES as AREAS} from "../../config/training-development.config.js";
import {unifiedTrainingV93 as messages} from "../../locales/unifiedTrainingV93.js";
import {fillMissingTrainingMinutes,canFillTrainingMinutes} from "../../domain/player360/TrainingQuickV95.js";
import {ESSENTIAL_GUIDE_V95} from "../../locales/essentialGuideV95.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const pid=p=>String(p.player_id??p.id??"");
const name=p=>p?.name||[p?.first_name??p?.firstName,p?.last_name??p?.lastName].filter(Boolean).join(" ")||"—";
const getCopy=()=>messages[I18n.getLocale?.()]||messages.es;
const fastCopy=()=>ESSENTIAL_GUIDE_V95[I18n.getLocale?.()]||ESSENTIAL_GUIDE_V95.es;
const motionLabel=()=>({es:"Análisis de tiro · Motion",ca:"Anàlisi del tir · Motion",en:"Shot analysis · Motion",fr:"Analyse du tir · Motion"}[I18n.getLocale?.()]||"Análisis de tiro · Motion");
const check=(v)=>v?" checked":"";
const num=v=>v===""?null:Number(v);
const styles=`<style>
.v93-training{display:grid;gap:12px;min-width:0}.v93-training *{box-sizing:border-box;min-width:0}
.v93-card{display:grid;gap:12px;background:#fff;border:1px solid #d6d0e1;border-radius:14px;padding:16px;color:#172033}
.v93-training h2,.v93-training h3,.v93-training p{margin:0}.v93-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.v93-training label{display:grid;gap:5px;font-size:14px}.v93-training input:not([type=checkbox]),.v93-training select,.v93-training textarea,.v93-training button{width:100%;min-width:0;min-height:44px;font:inherit;padding:9px;border:1px solid #c1b8d1;border-radius:8px}
.v93-training input[type=checkbox]{width:20px;height:20px;flex:none;accent-color:#593592}.v93-training label.v93-check{display:flex;align-items:center;gap:9px;text-decoration:none!important}.v93-check span{text-decoration:none!important}
.v93-training button{background:#fff;color:#392267;cursor:pointer;font-weight:650}.v93-training button.v93-primary,.v93-training button[aria-pressed=true]{background:#593592;color:white}.v93-training button:disabled{opacity:.5;cursor:default}
.v93-row{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.v93-row button{width:auto}.v93-ratings{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:5px}
.v93-training details>summary{cursor:pointer;padding:8px 0;font-weight:700;overflow-wrap:anywhere}.v93-status{display:block;font-size:12px;color:#8a4e11}.v93-status.done{color:#187647}
.v93-training small{font-size:12px;color:#526079}.v93-training :focus-visible{outline:3px solid #9767d8;outline-offset:2px}
@media(max-width:520px){.v93-card{padding:12px}.v93-row button{flex:1}.v93-grid{gap:8px}.v93-training input[type=date]{appearance:none;-webkit-appearance:none}}
</style>`;
export class UnifiedTrainingV93View extends TrainingView{
 constructor(client,auth){super(client,auth);this.unified=new UnifiedTrainingService(client);this.draft=null;this.historyPage=0;this.rosterPage=0;this.guestPage=0;this.guestQuery="";this.guestOpen=false;this.guestResult={rows:[],pages:0};this.identities=new Map();this.feedback=new Map();this.filter={date:"",kind:"",areas:[],player:""};this.openPeople=new Set();this.notice="";this.busy=false;this.guestSeq=0;}
 c(k){return esc(getCopy()[k]||k);}
 async _load(){
  await super._load();this.feedback.clear();this.identities.clear();this.feedbackReady=new Set();
  const groups=new Map();
  for(const s of this.sessions||[]){if(!groups.has(s.team_season_id))groups.set(s.team_season_id,new Set());for(const p of s.participants||[])groups.get(s.team_season_id).add(p.player_id);}
  for(const [season,ids] of groups){
   try{const rows=await this.unified.staff(season);this.feedback.set(season,Array.isArray(rows)?rows:[]);this.feedbackReady.add(season);}catch{}
   try{for(const p of await this.playerDirectoryService.resolve({teamSeasonId:season,playerIds:[...ids]}))this.identities.set(pid(p),p);}catch{}
  }
 }
 _renderTrainingPanel(){
 const legacy=super._renderTrainingPanel();
 const start=legacy.indexOf('<div class="p360-report-actions">');
 const end=start>=0?legacy.indexOf('</div>',start):-1;
 const exchange=start>=0&&end>=0?legacy.slice(start,end+6):"";
 return `<section id="p360-panel-training" class="p360-tab-panel">${styles}<div class="v93-training" data-v93-root></div>${exchange}</section>`;
 }
 async render(containerId,teamId){this.draft=null;await super.render(containerId,teamId);const root=document.getElementById(containerId||this.containerId)?.querySelector("[data-v93-root]");if(root){this.root=root;const heading=root.closest(".p360-training-view")?.querySelector(".p360-hero");if(heading){const h=heading.querySelector("h1"),p=heading.querySelector("p");if(h)h.textContent=getCopy().title;if(p)p.remove();}this.paint();}}
 _draftFor(s){return unifiedDraft(s,this.feedback.get(s.team_season_id)||[]);}
 start(s=null,clone=false){
  const d=s?this._draftFor(s):unifiedDraft({team_season_id:this.teamSeasonId,session_date:this._defaultDate()});
  if(clone){d.id=null;d.revision=null;d.date=this._defaultDate();d.teamSeasonId=this.teamSeasonId;d.people=d.people.map(p=>({id:p.id,minutes:null,notes:"",scores:{}}));d.notes="";}
  this.draft=d;this.source=s&&!clone?s:null;this.rosterPage=0;this.guestPage=0;this.guestOpen=false;this.guestQuery="";this.openPeople.clear();this.notice="";this.paint();
 }
 person(id){return this.draft?.people.find(p=>String(p.id)===String(id));}
 playerName(id){return name(this.identities.get(String(id))||this._playerDirectory().get(String(id))||{name:String(id)});}
 roster(){return this.draft?.teamSeasonId===this.teamSeasonId?(this._eligiblePlayers(this.draft.date)||[]):[];}
 add(p){const id=pid(p);if(!id)return;this.identities.set(id,p);if(!this.person(id))this.draft.people.push({id,minutes:null,notes:"",scores:{}});}
 remove(id){const p=this.person(id);if(p?.participantId){this.notice=getCopy().removeWarning;return;}this.draft.people=this.draft.people.filter(p=>String(p.id)!==String(id));}
 pagination(page,pages,scope){return pages>1?`<div class="v93-row"><button type="button" data-page="${scope}:-1" ${page===0?"disabled":""}>${this.c("prev")}</button><small>${this.c("page")} ${page+1}/${pages}</small><button type="button" data-page="${scope}:1" ${page+1>=pages?"disabled":""}>${this.c("next")}</button></div>`:"";}
 playerCheck(p){const id=pid(p),selected=!!this.person(id);return `<label class="v93-check"><input type="checkbox" data-player="${esc(id)}"${check(selected)}><span>${esc(name(p))}</span></label>`;}
 areaChecks(selected,field){return `<div class="v93-grid">${AREAS.map(a=>`<label class="v93-check"><input type="checkbox" data-${field}="${a}"${check(selected.includes(a))}><span>${this.c(a)}</span></label>`).join("")}</div>`;}
 history(){
  const f=this.filter,all=(this.sessions||[]).filter(s=>{const d=this._draftFor(s);return (!f.date||d.date===f.date)&&(!f.kind||d.kind===f.kind)&&(!f.areas.length||f.areas.some(a=>d.areas.includes(a)))&&(!f.player||d.people.some(p=>this.playerName(p.id).toLowerCase().includes(f.player.toLowerCase())));});
  const pg=pageOf(all,this.historyPage);this.historyPage=pg.page;
  return `<div class="v93-card"><h2>${this.c("title")}</h2>${this._can(Permission.CREATE_TRAINING)?`<button class="v93-primary" data-action="new">${this.c("new")}</button>`:""}${this.teamSeasonId&&this._can(Permission.EDIT_TRAINING)?`<button data-action="motion-replay" type="button">${esc(motionLabel())}</button>`:""}<div class="v93-grid"><label>${this.c("date")}<input data-filter="date" type="date" value="${esc(f.date)}"></label><label>${this.c("kind")}<select data-filter="kind"><option value="">${this.c("any")}</option>${["TEAM","TECHNIFICATION"].map(k=>`<option value="${k}" ${f.kind===k?"selected":""}>${this.c(k)}</option>`).join("")}</select></label><div>${this.c("areas")}${this.areaChecks(f.areas,"filter-area")}</div><label>${this.c("players")}<input data-filter="player" value="${esc(f.player)}" placeholder="${this.c("search")}"></label></div><button data-action="filter">${this.c("filter")}</button></div>${pg.items.map(s=>{const d=this._draftFor(s);return `<article class="v93-card"><small>${esc(d.date)} · ${this.c(d.kind||"unspecified")}</small><h3>${esc(d.title)}</h3><p>${d.duration??"—"} min · ${d.people.length} ${this.c("players")}</p><small>${d.areas.map(a=>this.c(a)).join(" · ")||this.c("missing")}</small><small>${d.people.filter(p=>p.submitted).length} ${this.c("evaluated")} · ${d.people.filter(p=>p.requested&&!p.submitted).length} ${this.c("pending")}</small><div class="v93-row">${this._canEditTrainingSession(s)?`<button data-edit="${esc(s.id)}">${this.c("edit")}</button>`:""}${this._can(Permission.CREATE_TRAINING)?`<button data-clone="${esc(s.id)}">${this.c("clone")}</button>`:""}${this._canForTrainingSession(s,Permission.DELETE_TRAINING)?`<button data-archive="${esc(s.id)}">${this.c("archive")}</button>`:""}</div></article>`;}).join("")||`<p>${this.c("noRecords")}</p>`}${this.pagination(pg.page,pg.pages,"history")}`;
 }
 personCard(p){const id=String(p.id);return `<details class="v93-card" data-person="${esc(id)}" ${this.openPeople.has(id)?"open":""}><summary>${esc(this.playerName(id))}<small> · ${p.minutes??"—"} min</small><span class="v93-status" data-iq-state="${p.submitted?"completed":p.requested||!p.participantId?"pending":"disabled"}">${this.c(p.submitted?"evaluated":p.requested?"pending":!p.participantId?"pending":"historic")}</span></summary><label>${this.c("minutes")}<input type="number" min="0" max="600" step="1" data-person-field="minutes" value="${esc(p.minutes??"")}"></label>${this.draft.areas.map(a=>`<div><label>${this.c(a)}</label><div class="v93-ratings">${[1,2,3,4,5].map(v=>`<button type="button" data-score="${a}:${v}" aria-pressed="${Number(p.scores[a])===v}">${v}</button>`).join("")}</div></div>`).join("")}<label>${this.c("notes")}<textarea data-person-field="notes" maxlength="4000" rows="3">${esc(p.notes)}</textarea></label>${p.submitted?`<section><h3>${this.c("feedback")}</h3>${Object.entries(p.selfScores||{}).filter(([,v])=>v!=null).map(([k,v])=>`<p>${this.c(k)}: ${esc(v)}/5</p>`).join("")}<p>${esc(p.selfNotes)}</p></section>`:""}</details>`;}
 editor(){
  const d=this.draft,r=this.roster(),pg=pageOf(r,this.rosterPage);this.rosterPage=pg.page;for(const p of r)this.identities.set(pid(p),p);
  return `<form class="v93-card" data-v93-form><h2>${this.c(d.id?"edit":"new")}</h2><label>${this.c("name")}<input data-field="title" required maxlength="250" value="${esc(d.title)}"></label><div class="v93-grid"><label>${this.c("date")}<input type="date" data-field="date" required value="${esc(d.date)}"></label><label>${this.c("duration")}<input type="number" min="1" max="600" step="1" data-field="duration" value="${esc(d.duration??"")}"></label></div><label>${this.c("kind")}<select data-field="kind" ${d.id?"":"required"}><option value="">${this.c("unspecified")}</option>${["TEAM","TECHNIFICATION"].map(k=>`<option value="${k}" ${d.kind===k?"selected":""}>${this.c(k)}</option>`).join("")}</select></label><h3>${this.c("areas")}</h3>${this.areaChecks(d.areas,"area")}<label>${this.c("sessionNotes")}<textarea data-field="notes" rows="4" maxlength="12000">${esc(d.notes)}</textarea></label>${this.source?.objective?`<small>${this.c("historicalObjective")}: ${esc(this.source.objective)}</small>`:""}${this.source?.blocks?.length?`<details><summary>${this.c("historicalBlocks")} (${this.source.blocks.length})</summary>${this.source.blocks.map(b=>`<p>${esc(b.title)} · ${esc(b.duration_minutes??"—")} min</p>`).join("")}</details>`:""}<h3>${this.c("players")} (${d.people.length})</h3>${r.length?`<label class="v93-check"><input type="checkbox" data-all${check(r.every(p=>this.person(pid(p))))}><span>${this.c("all")}</span></label>`:""}${pg.items.map(p=>this.playerCheck(p)).join("")}${this.pagination(pg.page,pg.pages,"roster")}<button type="button" data-action="guests">${this.c("guests")}</button>${this.guestOpen?`<div class="v93-card"><label>${this.c("search")}<input data-guest-query value="${esc(this.guestQuery)}"></label><button type="button" data-action="search">${this.c("search")}</button>${this.guestResult.rows.map(p=>this.playerCheck(p)).join("")}${this.pagination(this.guestPage,this.guestResult.pages,"guest")}</div>`:""}<h3>${this.c("individual")}</h3>${!d.id&&d.people.length?`<button type="button" data-action="fill-minutes" ${canFillTrainingMinutes(d)?"":"disabled"}>${esc(fastCopy().fill)}</button>`:""}${d.people.map(p=>this.personCard(p)).join("")}<div class="v93-row"><button type="button" data-action="cancel">${this.c("cancel")}</button><button type="submit" class="v93-primary" ${this.busy||d.id&&!this.feedbackReady.has(d.teamSeasonId)?"disabled":""}>${this.c("save")}</button></div></form>`;
 }
 async loadGuests(){const seq=++this.guestSeq;try{const result=await this.playerDirectoryService.search({teamSeasonId:this.draft.teamSeasonId,query:this.guestQuery,page:this.guestPage+1,pageSize:10});if(seq!==this.guestSeq||!this.draft)return;this.guestResult=result;for(const p of result.rows)this.identities.set(pid(p),p);}catch{this.notice=getCopy().error;}this.paint();}
 paint(){
  const root=this.root;if(!root?.isConnected)return;root.innerHTML=(this.notice?`<p role="status" class="v93-card">${esc(this.notice)}</p>`:"")+(this.draft?this.editor():this.history());
  root.querySelectorAll("[data-person]").forEach(el=>el.addEventListener("toggle",()=>el.open?this.openPeople.add(el.dataset.person):this.openPeople.delete(el.dataset.person)));
  root.oninput=e=>{const el=e.target;if(el.dataset.field&&this.draft)this.draft[el.dataset.field]=el.dataset.field==="duration"?num(el.value):el.value;if(el.dataset.personField){const p=this.person(el.closest("[data-person]").dataset.person);p[el.dataset.personField]=el.dataset.personField==="minutes"?num(el.value):el.value;}if(el.dataset.field==="duration"){const fill=root.querySelector("[data-action=fill-minutes]");if(fill)fill.disabled=!canFillTrainingMinutes(this.draft);}if(el.dataset.filter)this.filter[el.dataset.filter]=el.value;if(el.hasAttribute("data-guest-query"))this.guestQuery=el.value;};
  root.onchange=e=>{const el=e.target;if(el.dataset.filterArea){this.filter.areas=el.checked?[...new Set([...this.filter.areas,el.dataset.filterArea])]:this.filter.areas.filter(a=>a!==el.dataset.filterArea);}if(el.dataset.field==="date")this.paint();if(el.dataset.area){this.draft.areas=el.checked?[...new Set([...this.draft.areas,el.dataset.area])]:this.draft.areas.filter(a=>a!==el.dataset.area);this.paint();}if(el.dataset.player){const p=this.identities.get(el.dataset.player);if(el.checked&&p)this.add(p);else this.remove(el.dataset.player);this.paint();}if(el.hasAttribute("data-all")){for(const p of this.roster())el.checked?this.add(p):this.remove(pid(p));this.paint();}};
  root.onclick=async e=>{const b=e.target.closest("button");if(!b||this.busy)return;const x=b.dataset;
   if(x.edit||x.clone){const s=this.sessions.find(s=>String(s.id)===String(x.edit||x.clone));if(s)this.start(s,!!x.clone);return;}
   if(x.archive){if(confirm(getCopy().archived)){try{await this.service.archiveSession(x.archive);await this._load();}catch{this.notice=getCopy().error;}this.paint();}return;}
   if(x.score){const p=this.person(b.closest("[data-person]").dataset.person),[a,v]=x.score.split(":");p.scores[a]=Number(p.scores[a])===Number(v)?null:Number(v);this.paint();return;}
   if(x.page){const [scope,step]=x.page.split(":");this[scope+"Page"]+=Number(step);if(scope==="guest")await this.loadGuests();else this.paint();return;}
   switch(x.action){case "motion-replay":{if(!this.teamSeasonId||!this._can(Permission.EDIT_TRAINING))return;const season=this.teamSeasonId;const contextRoot=this.root;try{const {openShotReplayImport}=await import("../../features/motion-shots/ShotReplayImport.js");openShotReplayImport(contextRoot,{locale:I18n.getLocale?.(),canOpen:()=>contextRoot?.isConnected&&this.teamSeasonId===season&&this._can(Permission.EDIT_TRAINING)});}catch(error){this.notice=getCopy().error;this.paint();}break;}case "fill-minutes":if(canFillTrainingMinutes(this.draft)&&confirm(fastCopy().fillConfirm)){fillMissingTrainingMinutes(this.draft);this.notice=fastCopy().filled;this.paint();}break;case "new":this.start();break;case "cancel":this.draft=null;this.paint();break;case "filter":this.historyPage=0;this.paint();break;case "guests":this.guestOpen=!this.guestOpen;if(this.guestOpen){this.guestPage=0;await this.loadGuests();}else this.paint();break;case "search":this.guestPage=0;await this.loadGuests();break;}
  };
  root.onsubmit=async e=>{e.preventDefault();if(!this.draft||this.busy)return;this.busy=true;this.paint();try{await this.unified.save(this.draft);this.draft=null;await this._load();this.notice=getCopy().saved;}catch(error){console.warn("V93 training save",error?.code||error?.message);this.notice=getCopy().error;}finally{this.busy=false;this.paint();}};
 }
}
