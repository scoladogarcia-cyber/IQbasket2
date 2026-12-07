/** V95 visual grouping for existing accounts. This is NOT a license snapshot
 * and must never be supplied to strictRouteAllowedV95 or a backend policy.
 * All existing route metadata and current RBAC/ABAC/entitlement gates remain.
 */
import {PACKAGE_NAVIGATION,PACKAGE_ROUTE_PREFERRED_OWNER,TEAM_DATA_NAV_KEYS} from "../../config/package-navigation.config.js";
import {Permission,ROLE_PERMISSIONS,ROUTE_PERMISSIONS} from "../../security/permissions.js";
import {resolvePackageNavigation} from "./PackageNavigationPolicy.js";

const generalKey="navigation.groups.general";
const accountKey="navigation.groups.account";
const generalKeys=["dashboard",...TEAM_DATA_NAV_KEYS,"reports","approvals","business"];
const accountKeys=["profile","privacy","feedback","settings"];
const routeOwner={...PACKAGE_ROUTE_PREFERRED_OWNER,training:"COACHES"};
const group=(titleKey,defaultTitle,items,extra={})=>({titleKey,defaultTitle,items,...extra});
const home=p=>({key:p.home,route:p.home,labelKey:"packages.dashboard",fallback:"Dashboard",
  svg:'<rect x="3" y="3" width="18" height="18" rx="3"></rect><path d="M3 10h18M10 10v11"></path>'});

export function experienceRouteVisibleV95(item,role) {
  if(!item||item.disabled)return false;
  const permissions=ROLE_PERMISSIONS[role]||[];
  if(item.key==="feedback")return permissions.includes(Permission.NAVIGATE_MODULE);
  const required=item.key==="player360"&&role==="JUGADOR"?Permission.VIEW_OWN_PLAYER_360:
    item.key==="player360"&&role==="FAMILIA_TUTOR"?Permission.VIEW_LINKED_PLAYER_360:ROUTE_PERMISSIONS[item.key];
  // Unknown existing entries stay visible only if already enabled, without
  // changing their existing route guard. The layout currently defines all keys.
  return !required||permissions.includes(required);
}

export function buildExperienceNavigationV95(groups,{role,verifiedPackageIds=null}={}){
  const access=resolvePackageNavigation({role,verifiedPackageIds});
  const available=new Map();
  for(const g of groups)for(const item of g.items)if(experienceRouteVisibleV95(item,role)&&!available.has(item.key))available.set(item.key,item);
  const used=new Set();
  const take=key=>{if(used.has(key)||!available.has(key))return [];used.add(key);return [available.get(key)];};
  const general=group(generalKey,"General",generalKeys.flatMap(take));
  const account=group(accountKey,"Account",accountKeys.flatMap(take));
  const modules=PACKAGE_NAVIGATION.map(p=>{
    const owned=p.routes.filter(k=>routeOwner[k]===p.id).flatMap(take);
    const dashboardAllowed=access.ids.includes(p.id)&&Boolean(available.get("dashboard"));
    return group(p.titleKey,p.id,[...(dashboardAllowed?[home(p)]:[]),...owned],{packageId:p.id});
  });
  // Preserve every remaining enabled legacy route instead of inventing new
  // privileges or losing older actions that are outside the product catalog.
  general.items.push(...[...available.keys()].flatMap(take));
  return [general,...modules,account].filter(g=>g.items.length);
}

/** Module shortcuts use an already-authorized package dashboard when present;
 * otherwise an existing route, never an unlicensed package-home URL. */
export function experienceModuleShortcutsV95(groups){
  return groups.filter(g=>g.packageId&&g.items.length).map(g=>{
    const target=g.items.find(i=>i.key==="package-"+g.packageId.toLowerCase())||g.items[0];
    return {packageId:g.packageId,titleKey:g.titleKey,defaultTitle:g.defaultTitle,target};
  });
}
