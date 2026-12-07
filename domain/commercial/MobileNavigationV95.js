/** Shared mobile navigation: only existing, enabled links; no authorization decisions. */
const priorities={FAMILIA_TUTOR:["family","passport","nutrition","reports"],JUGADOR:["player360","passport","training","nutrition"],ENTRENADOR:["training","games","players","team"],ANALISTA:["games","advanced","players","heatmap"],PREPARADOR_FISICO:["training","players","nutrition"],DEFAULT:["team","games","training","players"]};
const productPriorities={TEAMS:["team","games","players"],COACHES:["training","games","players"],PLAYERS:["player360","passport","training"],FAMILIES:["family","passport","reports"]};
export function mobileNavigationV95(groups,{role="",strict=false}={}){
 const byKey=new Map();
 for(const g of groups)for(const item of g.items)if(item.key&&!item.disabled&&!byKey.has(item.key))byKey.set(item.key,item);
 const keys=[...byKey.keys()],homes=keys.filter(k=>k.startsWith("package-"));
 const single=homes.length===1&&!byKey.has("dashboard")?homes[0]:null;
 const priority=single?(productPriorities[single.slice(8).toUpperCase()]||[]):(priorities[role]||priorities.DEFAULT);
 const order=[single||"dashboard",...priority,...keys.filter(k=>!["profile","settings","privacy","feedback","business","approvals"].includes(k)),...keys];
 const quick=[...new Set(order)].filter(k=>byKey.has(k)).slice(0,4).map(k=>byKey.get(k));
 const used=new Set(quick.map(i=>i.key));
 const drawer=strict?groups.map(g=>({...g,items:g.items.filter(i=>!used.has(i.key))})).filter(g=>g.items.length):groups;
 return {quick,drawer};
}
