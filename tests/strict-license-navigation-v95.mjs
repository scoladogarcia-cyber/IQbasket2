import assert from "node:assert/strict";
import {PACKAGE_NAVIGATION} from "../config/package-navigation.config.js";
import {resolveStrictLicenseAccess,buildStrictLicenseNavigation} from "../domain/commercial/StrictLicenseNavigationV95.js";
const keys=["dashboard","team","players","games","training","reports","advanced","heatmap","lineups","comparator","ask","passport","nutrition","player360","family","family-advisor","profile","privacy","feedback","settings","approvals","business","unmapped"];
const original=keys.map(key=>({key,route:key,marker:"original"}));
const groups=[{titleKey:"legacy",items:original}];
const grants=PACKAGE_NAVIGATION.map(p=>({packageId:p.id,active:true,homeAllowed:true,routeKeys:p.routes.filter(k=>k!=="tactics")}));
const account=["profile","privacy","feedback","settings"];
const nav=(snapshot,source=groups)=>buildStrictLicenseNavigation(source,resolveStrictLicenseAccess(snapshot));
const flatten=g=>g.flatMap(x=>x.items.map(i=>i.key));
for(let mask=0;mask<16;mask++){
 const chosen=grants.filter((_,i)=>mask&(1<<i));
 const result=nav({status:"VERIFIED",grants:chosen,systemRouteKeys:account});
 const all=flatten(result), expected=new Set([...account,...chosen.flatMap(g=>g.routeKeys),...chosen.map(g=>"package-"+g.packageId.toLowerCase()),...(chosen.length>1?["dashboard"]:[])]);
 assert.equal(all.length,new Set(all).size);
 assert.deepEqual(new Set(all),expected);
 assert.equal(result.filter(g=>g.packageId).length,chosen.length>1?chosen.length:0);
 if(chosen.length===1)assert.equal(result[0].titleKey,"navigation.groups.general");
 for(const key of new Set(chosen.flatMap(g=>g.routeKeys))){
   if(chosen.filter(g=>g.routeKeys.includes(key)).length>1)
     assert.ok(result[0].items.some(i=>i.key===key),key);
   assert.ok(result.flatMap(g=>g.items).includes(original.find(i=>i.key===key)));
 }
}
for(const snapshot of [null,{}, {status:"UNAVAILABLE",grants,globalSuperadmin:true,systemRouteKeys:account},{status:"VERIFIED",grants:[],systemRouteKeys:account}]){
 assert.ok(flatten(nav(snapshot)).every(k=>account.includes(k)));
}
const restricted=nav({status:"VERIFIED",grants:[{...grants[0],routeKeys:["games","players","unknown"],homeAllowed:false}],systemRouteKeys:account},[{items:original.map(i=>i.key==="players"?{...i,disabled:true}:i)}]);
assert.deepEqual(flatten(restricted),["games",...account]);
const inactive=nav({status:"VERIFIED",grants:[{...grants[0],active:false},{packageId:"UNKNOWN",active:true,routeKeys:keys}]});
assert.deepEqual(flatten(inactive),[]);
const dual=nav({status:"VERIFIED",grants:[grants[0],grants[0],grants[1]],operationalRouteKeys:["approvals","business"]});
assert.equal(flatten(dual).filter(k=>k==="games").length,1);
assert.ok(!flatten(dual).includes("business"));
const admin=nav({status:"VERIFIED",globalSuperadmin:true,systemRouteKeys:account,operationalRouteKeys:["business","approvals"]});
assert.equal(admin.filter(g=>g.packageId).length,4);
assert.ok(keys.every(k=>flatten(admin).includes(k)));
assert.equal(flatten(admin).length,new Set(flatten(admin)).size);
const tacticalItem={key:"tactics",route:"tactics"};const tacticalGroups=[{items:[...original,tacticalItem]}];
const tacticalSnapshot={status:"VERIFIED",grants:[{...grants[1],routeKeys:[...grants[1].routeKeys,"tactics"]}]};
assert.ok(!flatten(nav(tacticalSnapshot,tacticalGroups)).includes("tactics"));
assert.ok(flatten(nav({...tacticalSnapshot,tacticsAccess:{view:true}},tacticalGroups)).includes("tactics"));
console.log("STRICT_LICENSE_NAVIGATION_V95_OK");
