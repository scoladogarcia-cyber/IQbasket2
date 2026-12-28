/** Canonical route authorization for the staged commercial shell.
 * A license for a person never permits broad roster, game or training routes.
 */
export const TEAM_ROUTE_OPERATIONS=Object.freeze({team:"TEAM_READ",players:"ROSTER_READ",games:"GAME_READ",lineups:"LINEUPS_READ",advanced:"ADVANCED_READ",heatmap:"HEATMAP_READ",comparator:"COMPARATOR_READ",reports:"TEAM_REPORT",training:"TRAINING_READ",ask:"AI_TEAM"});
export const HOME_OPERATIONS=Object.freeze({TEAMS:"TEAM_HOME",COACHES:"COACH_HOME",PLAYERS:"PLAYER_HOME",FAMILIES:"FAMILY_HOME"});
const alias=Object.freeze({equipo:"team",jugadores:"players",player:"players",jugador:"players",partidos:"games",game:"games",quintetos:"lineups",calor:"heatmap",shotchart:"heatmap",comparador:"comparator",informes:"reports",informe:"reports",entrenamientos:"training",development:"training",desarrollo:"training","ask-ai":"ask",pregunta:"ask",preguntale:"ask",ai:"ask",ia:"ask","privacy-center":"privacy",privacidad:"privacy",perfil:"profile",configuracion:"settings",requests:"approvals",solicitudes:"approvals",bandeja:"approvals",negocio:"business","player-passport":"passport",pasaporte:"passport",nutricion:"nutrition","player-360":"player360","desarrollo-jugador":"player360",familia:"family",familias:"family",bienestar:"family-advisor",advisor:"family-advisor",hud:"live","live-hud":"live",easy:"easy-entry","entrada-facil":"easy-entry","live-entry":"easy-entry",registro:"boxscore"});
export function canonicalStrictRouteV95(route){const r=String(route||"").toLowerCase();return Object.hasOwn(alias,r)?alias[r]:r;}
export function strictRouteAllowedV95(snapshot,route,id=null,game=null){
 if(canonicalStrictRouteV95(route)==="tactics")return snapshot?.status==="VERIFIED"&&snapshot?.tacticsAccess?.view===true;
 if(!snapshot)return true; // legacy release mode only
 const r=canonicalStrictRouteV95(route);
 if(snapshot.status==="VERIFIED"&&snapshot.globalSuperadmin===true)return true; // existing RBAC still applies
 if(r==="dashboard"||snapshot.systemRouteKeys?.includes(r))return true;
 if(snapshot.status!=="VERIFIED")return false;
 if(snapshot.operationalRouteKeys?.includes(r))return true;
 const grants=snapshot.grants||[];
 if(r.startsWith("package-"))return grants.some(g=>g.active&&g.homeAllowed&&r==="package-"+g.packageId.toLowerCase());
 const routes=new Set(grants.flatMap(g=>g.active?g.routeKeys:[]));
 if(["passport","nutrition","player360","family","family-advisor"].includes(r))return !!id&&routes.has(r)&&snapshot.routeTargets?.[r]===String(id);
 if(["games","live","easy-entry","boxscore"].includes(r)){
  if(!routes.has("games"))return false;
  if(r==="games"&&(!id||id==="new"||id==="result"))return !id||snapshot.teamOperations?.includes("GAME_CREATE");
  if(!id||!game||String(game.id)!==String(id)||String(game.team_id??game.teamId)!==String(snapshot.teamScope?.teamId)||String(game.team_season_id??game.teamSeasonId)!==String(snapshot.teamScope?.teamSeasonId))return false;
  return snapshot.teamOperations?.includes(({games:"GAME_EDIT",live:"GAME_LIVE","easy-entry":"GAME_QUICK",boxscore:"BOXSCORE_READ"})[r])===true;
 }
 return routes.has(r);
}
export function strictPackagePlayersV95(snapshot,product,players){
 if(!snapshot||snapshot.globalSuperadmin)return players;
 const ids=new Set((snapshot.grants||[]).filter(g=>g.active&&g.packageId===product&&g.homeAllowed).flatMap(g=>g.playerIds||[]));
 return players.filter(p=>ids.has(String(p.player_id??p.id)));
}
