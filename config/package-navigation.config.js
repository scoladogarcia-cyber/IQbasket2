/** A product is a perspective on shared modules, not a separate data store. */
const product=(id,routes)=>Object.freeze({id,titleKey:"packages."+id+".title",home:"package-"+id.toLowerCase(),routes:Object.freeze(routes)});
export const PACKAGE_NAVIGATION=Object.freeze([
 product("TEAMS",["team","players","games","lineups","advanced","heatmap","reports","training"]),
 product("COACHES",["training","players","games","advanced","heatmap","comparator","reports","ask","tactics"]),
 product("PLAYERS",["players","passport","nutrition","training","reports","player360"]),
 product("FAMILIES",["family","family-advisor","players","passport","nutrition","reports"])
]);
export const TEAM_DATA_NAV_KEYS=Object.freeze(["team","players","games"]);
export const TRAINING_NAV_KEY="training";
export const COMMON_NAV_KEYS=Object.freeze(["dashboard","approvals","business","profile","privacy","feedback","settings"]);
export const PACKAGE_HOME_ROUTES=Object.freeze(PACKAGE_NAVIGATION.map(p=>p.home));

/** Keep meaningful functional submenus even when all four products are active.
 * Shared data and route authorization remain unchanged. If the preferred product
 * is not selected, the first selected product that includes the route hosts it.
 */
export const PACKAGE_ROUTE_PREFERRED_OWNER=Object.freeze({
 lineups:"TEAMS",advanced:"TEAMS",heatmap:"TEAMS",
 comparator:"COACHES",ask:"COACHES",tactics:"COACHES",
 passport:"PLAYERS",nutrition:"PLAYERS",player360:"PLAYERS",
 family:"FAMILIES","family-advisor":"FAMILIES"
});
