/** Presentation policy only. RBAC/ABAC and backend remain authoritative. */
import {PACKAGE_NAVIGATION,COMMON_NAV_KEYS,TEAM_DATA_NAV_KEYS,TRAINING_NAV_KEY,PACKAGE_ROUTE_PREFERRED_OWNER} from "../../config/package-navigation.config.js";
const known=new Set(PACKAGE_NAVIGATION.map(p=>p.id));
export function resolvePackageNavigation({role,verifiedPackageIds=null}={}){
 if(["ADMIN","SUPERADMIN"].includes(role))return {mode:"ADMIN",ids:[...known]};
 // Future trusted, subject-scoped server snapshot. No role/plan-label/localStorage inference.
 if(!Array.isArray(verifiedPackageIds))return {mode:"LEGACY",ids:[]};
 const ids=[...new Set(verifiedPackageIds.filter(id=>known.has(id)))];
 return ids.length?{mode:"LICENSED",ids}:{mode:"LEGACY",ids:[]};
}
export function buildPackageNavigation(groups,access){
 const available=new Map(groups.flatMap(g=>g.items).map(i=>[i.key,i]));
 // General navigation is independent of commercial products and legacy role layout.
 // Move links, never recreate them: the original permission and route metadata survive.
 const generalKey="navigation.groups.general";
 const generalKeys=["dashboard",...TEAM_DATA_NAV_KEYS,"approvals","business"];
 if(access.mode==="LEGACY"){
  const original=groups.find(g=>g.titleKey===generalKey);
  const items=[...new Set([...generalKeys,...(original?.items||[]).map(i=>i.key)])].map(key=>available.get(key)).filter(Boolean);
  const used=new Set(items.map(i=>i.key));
  return [{titleKey:generalKey,defaultTitle:"General",...original,items},
   ...groups.filter(g=>g.titleKey!==generalKey).map(g=>({...g,items:g.items.filter(i=>!used.has(i.key))}))].filter(g=>g.items.length);
 }
 const selected=PACKAGE_NAVIGATION.filter(p=>access.ids.includes(p.id));
 const counts=new Map();
 for(const p of selected)for(const key of p.routes)counts.set(key,(counts.get(key)||0)+1);
 const used=new Set();
 const take=key=>{if(used.has(key)||!available.has(key))return [];used.add(key);return [available.get(key)];};
 const ownerOf=key=>{
  const candidates=selected.filter(p=>p.routes.includes(key));
  return candidates.find(p=>p.id===PACKAGE_ROUTE_PREFERRED_OWNER[key])?.id||candidates[0]?.id;
 };
 // Only genuinely cross-cutting routes without a designated primary workspace
 // go into Team data. Do not empty a package by treating every overlap as common.
 const shared=[...available.keys()].filter(key=>counts.get(key)>1&&!PACKAGE_ROUTE_PREFERRED_OWNER[key]);
 const general={titleKey:"navigation.groups.general",defaultTitle:"General",items:generalKeys.flatMap(take)};
 const account={titleKey:"navigation.groups.account",defaultTitle:"Account",items:COMMON_NAV_KEYS.flatMap(take)};
 const training=selected.some(p=>p.routes.includes(TRAINING_NAV_KEY))
   ? {titleKey:"player360.training.nav",defaultTitle:"Training",items:take(TRAINING_NAV_KEY)}
   : {items:[]};
 const common={titleKey:"packages.common",defaultTitle:"Team data",items:shared.flatMap(take)};
 const modules=selected.map(p=>({packageId:p.id,titleKey:p.titleKey,defaultTitle:p.id,items:[
 {key:p.home,route:p.home,labelKey:"packages.dashboard",fallback:"Dashboard",svg:'<rect x="3" y="3" width="18" height="18" rx="3"></rect><path d="M3 10h18M10 10v11"></path>'},
 ...p.routes.filter(key=>ownerOf(key)===p.id).flatMap(take)]}));
 // In the admin rollout retain all prior actions; no route or permission is removed.
 if(access.mode==="ADMIN")for(const key of available.keys())common.items.push(...take(key));
 // Existing authorized legacy routes are never removed when a package is added.
 const remainder=access.mode==="LICENSED"?groups.map(g=>({...g,items:g.items.flatMap(i=>take(i.key))})).filter(g=>g.items.length):[];
 return [general,common,training,...modules,...remainder,account].filter(g=>g.items.length);
}
