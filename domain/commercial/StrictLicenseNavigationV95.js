/**
 * Strict commercial navigation V95. Input must come from an authenticated,
 * resource-scoped server response AND effective authorization checks.
 * This module is presentation only, never a security boundary.
 */
import {PACKAGE_NAVIGATION} from "../../config/package-navigation.config.js";

const SYSTEM_KEYS = ["profile","privacy","feedback","settings"];
const GENERAL = "navigation.groups.general";
const ACCOUNT = "navigation.groups.account";
const group = (titleKey, defaultTitle, items, extra={}) => ({titleKey,defaultTitle,items,...extra});
const home = p => ({key:p.home,route:p.home,labelKey:"packages.dashboard",fallback:"Dashboard",
  svg:'<rect x="3" y="3" width="18" height="18" rx="3"></rect><path d="M3 10h18M10 10v11"></path>'});

/**
 * status must be VERIFIED; unavailable/missing is NOT legacy or licensed.
 * Each grant identifies the purchased product and routes actually permitted
 * in the current scope. Role, local storage and generic plan feature flags
 * must never be treated as proof of purchase.
 * Global superadmin is a server-confirmed flag, not a local role label.
 */
export function resolveStrictLicenseAccess(snapshot) {
  const verified = snapshot?.status === "VERIFIED";
  const globalSuperadmin = verified && snapshot.globalSuperadmin === true;
  const grants = Array.isArray(snapshot?.grants) ? snapshot.grants : [];
  const eligibleRoutes=p=>p.routes.filter(key=>key!=="tactics"||snapshot?.tacticsAccess?.view===true);
  const packages = PACKAGE_NAVIGATION.flatMap(p => {
    if (globalSuperadmin) return [{...p, homeAllowed:true, licensedRoutes:eligibleRoutes(p)}];
    if (!verified) return [];
    const matching = grants.filter(g => g?.packageId === p.id && g.active === true);
    if (!matching.length) return [];
    const routes = new Set(matching.flatMap(g => Array.isArray(g.routeKeys) ? g.routeKeys : []));
    return [{...p,homeAllowed:matching.some(g=>g.homeAllowed===true),
      licensedRoutes:eligibleRoutes(p).filter(key=>routes.has(key))}];
  });
  const systemRouteKeys = Array.isArray(snapshot?.systemRouteKeys)
    ? snapshot.systemRouteKeys.filter(key=>SYSTEM_KEYS.includes(key)) : [];
  const operationalRouteKeys = verified && Array.isArray(snapshot?.operationalRouteKeys)
    ? snapshot.operationalRouteKeys.filter(key=>key==="approvals" || (key==="business" && globalSuperadmin))
    : [];
  return {status:verified?"VERIFIED":"UNAVAILABLE",globalSuperadmin,packages,systemRouteKeys,operationalRouteKeys,tacticsAllowed:verified&&snapshot?.tacticsAccess?.view===true};
}

/**
 * The caller supplies existing route metadata after RBAC/ABAC checks.
 * Disabled entries are deliberately omitted for licensed users.
 * Identical shared routes are rendered once, using their original metadata.
 * A single product is flattened into General; multiple products retain their
 * own home and unique features. A failed license lookup exposes no product.
 */
export function buildStrictLicenseNavigation(groups, access) {
  const available = new Map(groups.flatMap(g=>g.items).filter(i=>!i.disabled&&(i.key!=="tactics"||access.tacticsAllowed)).map(i=>[i.key,i]));
  const used = new Set();
  const take = key => {
    if (used.has(key) || !available.has(key)) return [];
    used.add(key); return [available.get(key)];
  };
  const packages = access.packages;
  const counts = new Map();
  for (const p of packages) for (const key of p.licensedRoutes) {
    counts.set(key,(counts.get(key)||0)+1);
  }
  const single = packages.length===1;
  const general = group(GENERAL,"General",[]);
  if (single) {
    const p = packages[0];
    if (p.homeAllowed) general.items.push(home(p));
    general.items.push(...p.licensedRoutes.flatMap(take));
  } else if (packages.length>1) {
    // The global home must itself be allowed by the caller.
    general.items.push(...take("dashboard"));
    general.items.push(...[...counts.keys()].filter(k=>counts.get(k)>1).flatMap(take));
  }
  general.items.push(...access.operationalRouteKeys.flatMap(take));
  const modules = single ? [] : packages.map(p=>group(p.titleKey,p.id,[
    ...(p.homeAllowed?[home(p)]:[]),
    ...p.licensedRoutes.filter(k=>counts.get(k)===1).flatMap(take)
  ],{packageId:p.id}));
  const account = group(ACCOUNT,"Account",access.systemRouteKeys.flatMap(take));
  // Admin-only routes outside the product catalogue are retained only for
  // a verified global superadmin, not for club-level admins.
  if(access.globalSuperadmin) {
    for(const key of available.keys()) if(!SYSTEM_KEYS.includes(key)) general.items.push(...take(key));
  }
  return [general,...modules,account].filter(g=>g.items.length);
}
