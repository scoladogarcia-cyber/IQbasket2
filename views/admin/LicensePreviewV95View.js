/** Read-only commercial preview; host verifies global SUPERADMIN on server. */
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";
import {resolveStrictLicenseAccess,buildStrictLicenseNavigation} from "../../domain/commercial/StrictLicenseNavigationV95.js";
import {mobileNavigationV95} from "../../domain/commercial/MobileNavigationV95.js";
import {LICENSE_PREVIEW_V95} from "../../locales/licensePreviewV95.js";
const labels={dashboard:"dashboard",team:"team",players:"players",games:"games",training:"player360.training.nav",lineups:"lineups",advanced:"advanced_stats",heatmap:"heatmap_analysis",comparator:"comparator",reports:"reports",ask:"ask_ai",passport:"player_passport",nutrition:"player360.nutrition.nav",player360:"player360",family:"family_workspace","family-advisor":"family_advisor",profile:"profile",privacy:"privacy_center",feedback:"feedback",settings:"settings"};
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
export function previewLicenseMenus(ids){
 const grants=PACKAGE_NAVIGATION.filter(p=>ids.includes(p.id)).map(p=>({packageId:p.id,active:true,homeAllowed:true,routeKeys:p.routes}));
 const groups=buildStrictLicenseNavigation([{items:Object.entries(labels).map(([key,labelKey])=>({key,labelKey,route:key}))}],resolveStrictLicenseAccess({status:"VERIFIED",grants,systemRouteKeys:["profile","privacy","feedback","settings"]}));
 return {groups,...mobileNavigationV95(groups,{strict:true})};
}
export function mountLicensePreviewV95(root,{locale="es",translate=k=>k,serverVerified=false}={}){
 if(!root)return;
 root.replaceChildren();
 if(serverVerified!==true)return;
 const copy=LICENSE_PREVIEW_V95[locale]||LICENSE_PREVIEW_V95.es,selected=new Set(["TEAMS","COACHES"]);
 const tr=k=>esc(translate(k));
 const title=g=>g.packageId?tr(g.titleKey):esc(g.titleKey==="navigation.groups.general"?copy.general:copy.account);
 const item=i=>tr(i.key.startsWith("package-")?"packages."+i.key.slice(8).toUpperCase()+".title":i.labelKey);
 root.innerHTML=`<article class="biz-card" data-license-preview-v95 style="min-width:0;overflow-wrap:anywhere"><h2>${esc(copy.title)}</h2><p>${esc(copy.hint)}</p><fieldset style="border:0;padding:0;display:grid;gap:8px;min-width:0"><legend>${esc(copy.title)}</legend>${PACKAGE_NAVIGATION.map(p=>`<label style="display:flex;align-items:center;gap:8px;min-height:44px"><input type="checkbox" data-preview-product="${p.id}" ${selected.has(p.id)?"checked":""}> ${tr(p.titleKey)}</label>`).join("")}</fieldset><div data-preview-result aria-live="polite"></div></article>`;
 const output=root.querySelector("[data-preview-result]");
 function paint(){
  const {groups,quick,drawer}=previewLicenseMenus([...selected]);
  const list=g=>`<section><h4>${title(g)}</h4><ul>${g.items.map(i=>`<li data-preview-route="${esc(i.key)}">${item(i)}</li>`).join("")}</ul></section>`;
  output.innerHTML=`${!selected.size?`<p>${esc(copy.none)}</p>`:""}<h3>${esc(copy.desktop)}</h3><div data-preview-desktop>${groups.map(list).join("")}</div><h3>${esc(copy.mobile)}</h3><div data-preview-mobile><ul style="display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0">${quick.map(i=>`<li data-preview-route="${esc(i.key)}" style="border:1px solid currentColor;border-radius:8px;padding:8px">${item(i)}</li>`).join("")}</ul><details><summary>${esc(copy.more)}</summary>${drawer.map(list).join("")}</details></div>`;
 }
 root.querySelectorAll("[data-preview-product]").forEach(input=>input.addEventListener("change",()=>{if(input.checked)selected.add(input.dataset.previewProduct);else selected.delete(input.dataset.previewProduct);paint();}));
 paint();
}
