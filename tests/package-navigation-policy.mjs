import assert from "node:assert/strict";
import {resolvePackageNavigation,buildPackageNavigation} from "../domain/commercial/PackageNavigationPolicy.js";
import {PACKAGE_NAVIGATION} from "../config/package-navigation.config.js";
import {ROUTE_PERMISSIONS,Permission} from "../security/permissions.js";
import {TranslationStore} from "../services/TranslationStore.js";
const keys=["dashboard","team","games","lineups","advanced","heatmap","training","comparator","players","passport","nutrition","family","family-advisor","reports","ask","business","profile","privacy","feedback","settings","approvals"];
const legacy=[{titleKey:"legacy",items:keys.map(key=>({key,route:key}))}];
for(const role of ["ADMIN","SUPERADMIN"]){
 const groups=buildPackageNavigation(legacy,resolvePackageNavigation({role}));
 assert.equal(groups.filter(g=>g.packageId).length,4);
 const all=groups.flatMap(g=>g.items.map(i=>i.key));
 assert.equal(new Set(all).size,all.length);
 for(const key of keys)assert.ok(all.includes(key),key);
 assert.ok(groups.find(g=>g.titleKey==="packages.common").items.some(i=>i.key==="reports"));
 const expected={TEAMS:["lineups","advanced","heatmap"],COACHES:["comparator","ask"],PLAYERS:["passport","nutrition"],FAMILIES:["family","family-advisor"]};
 for(const [id,keys] of Object.entries(expected)){
  const group=groups.find(g=>g.packageId===id);
  for(const key of keys)assert.ok(group.items.some(i=>i.key===key),id+" "+key);
  assert.equal(group.items[0].labelKey,"packages.dashboard");
 }
}
const legacyResult=buildPackageNavigation(legacy,resolvePackageNavigation({role:"ENTRENADOR"}));
assert.deepEqual(legacyResult[0].items.map(i=>i.key),["dashboard","team","players","games","approvals","business"]);
assert.deepEqual(legacyResult.flatMap(g=>g.items.map(i=>i.key)).sort(),[...keys].sort());
const locked=buildPackageNavigation([{titleKey:"legacy",items:[{key:"team",disabled:true,route:"team"}]}],resolvePackageNavigation({role:"JUGADOR"}));
assert.equal(locked[0].items[0].disabled,true);
const selected=resolvePackageNavigation({role:"ENTRENADOR",verifiedPackageIds:["COACHES","PLAYERS","COACHES","invalid"]});
assert.deepEqual(selected.ids,["COACHES","PLAYERS"]);
const combined=buildPackageNavigation(legacy,selected);
assert.deepEqual(combined.filter(g=>g.packageId).map(g=>g.packageId),["COACHES","PLAYERS"]);
assert.equal(combined.flatMap(g=>g.items).filter(i=>i.key==="reports").length,1);
assert.ok(combined.find(g=>g.titleKey==="packages.common").items.some(i=>i.key==="reports"));
assert.ok(combined.find(g=>g.packageId==="COACHES").items.some(i=>i.key==="advanced"));
assert.ok(combined.find(g=>g.packageId==="PLAYERS").items.some(i=>i.key==="passport"));
const familiesOnly=buildPackageNavigation(legacy,resolvePackageNavigation({role:"FAMILIA_TUTOR",verifiedPackageIds:["FAMILIES"]}));
assert.ok(familiesOnly.find(g=>g.packageId==="FAMILIES").items.some(i=>i.key==="passport"));
assert.equal(buildPackageNavigation(legacy,resolvePackageNavigation({role:"ENTRENADOR",verifiedPackageIds:[]})).filter(g=>g.packageId).length,0);
for(const lang of ["es","ca","en","fr"]){await TranslationStore.setLanguage(lang);for(const p of PACKAGE_NAVIGATION){assert.equal(ROUTE_PERMISSIONS[p.home],Permission.VIEW_DASHBOARD);assert.notEqual(TranslationStore.t(p.titleKey),p.titleKey);}}
for(const [lang,label] of Object.entries({es:"Datos del equipo",ca:"Dades de l’equip",en:"Team data",fr:"Données de l’équipe"})){
 await TranslationStore.setLanguage(lang);
 assert.equal(TranslationStore.t("packages.common"),label);
}
const admin=buildPackageNavigation(legacy,resolvePackageNavigation({role:"ADMIN"}));
const data=admin.find(g=>g.titleKey==="packages.common");
for(const key of ["team","players","games"]){assert.ok(admin.find(g=>g.titleKey==="navigation.groups.general").items.some(i=>i.key===key),key);assert.ok(!data.items.some(i=>i.key===key),key);}
assert.ok(!data.items.some(i=>i.key==="training"));
assert.deepEqual(admin.find(g=>g.titleKey==="player360.training.nav").items.map(i=>i.key),["training"]);
const teamsOnly=buildPackageNavigation(legacy,resolvePackageNavigation({role:"ENTRENADOR",verifiedPackageIds:["TEAMS"]}));
assert.deepEqual(teamsOnly.find(g=>g.titleKey==="navigation.groups.general").items.map(i=>i.key),["dashboard","team","players","games","approvals","business"]);
assert.ok(!teamsOnly.some(g=>g.packageId&&g.items.some(i=>["team","players","games"].includes(i.key))));
assert.ok(teamsOnly.find(g=>g.titleKey==="player360.training.nav").items.some(i=>i.key==="training"));
for(const key of ["profile","settings","privacy","dashboard","business"])assert.ok(!data.items.some(i=>i.key===key));
console.log("PACKAGE_NAVIGATION_POLICY_OK");

await import("./strict-license-navigation-v95.mjs");
await import("./mobile-license-navigation-v95.mjs");
await import("./essential-dashboard-v95.mjs");
await import("./scoped-product-license-v95.mjs");

await import("./quick-actions-v95.mjs");

await import("./license-admin-v95.mjs");

await import("./product-operation-v95.mjs");
await import("./product-operation-sql-v95.mjs");

await import("./essential-guide-quick-training-v95.mjs");

await import("./period-presets-v95.mjs");

await import("./result-only-v95.mjs");

await import("./result-only-metrics-v95.mjs");

await import("./strict-session-integration-v95.mjs");

await import("./local-assistant-v95.mjs");

await import("./controlled-rollout-v95.mjs");

await import("./database-release-bundle-v95.mjs");
await import("./billing-reporting-contract-v95.mjs");

await import("./additional-scope-guards-v95.mjs");
