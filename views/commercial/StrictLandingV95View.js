import {TranslationStore} from "../../services/TranslationStore.js";
import {I18n} from "../../services/I18nService.js";
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";
const esc=v=>String(v??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
const copy={es:["Tus módulos","No hay módulos disponibles en este ámbito. Revisa tu licencia o cambia de equipo."],ca:["Els teus mòduls","No hi ha mòduls disponibles en aquest àmbit."],en:["Your modules","No modules available in this scope."],fr:["Vos modules","Aucun module disponible dans ce périmètre."]};
export function renderStrictLandingV95(root,snapshot){
 const c=copy[I18n.getLocale?.()]||copy.es;
 const homes=snapshot.status==="VERIFIED"?PACKAGE_NAVIGATION.filter(p=>snapshot.grants.some(g=>g.packageId===p.id&&g.active&&g.homeAllowed)):[];
 root.innerHTML=`<section class="iq-pd-card" style="padding:18px"><h1>${esc(c[0])}</h1><div class="v95-quick-actions">${homes.map(p=>`<a href="#/${p.home}">${esc(TranslationStore.t(p.titleKey))}</a>`).join("")||`<p>${esc(c[1])}</p>`}</div></section>`;
}
