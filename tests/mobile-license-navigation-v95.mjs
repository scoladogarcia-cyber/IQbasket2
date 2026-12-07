import assert from "node:assert/strict";
import {mobileNavigationV95} from "../domain/commercial/MobileNavigationV95.js";
import {previewLicenseMenus} from "../views/admin/LicensePreviewV95View.js";
import {LICENSE_PREVIEW_V95} from "../locales/licensePreviewV95.js";
const fixture=[{items:["dashboard","team","games","training","players","family","passport","nutrition","reports","player360","settings"].map(key=>({key,route:key}))}];
const quickFor=role=>mobileNavigationV95(fixture,{role}).quick.map(i=>i.key);
assert.deepEqual(quickFor("ENTRENADOR"),["dashboard","training","games","players"]);
assert.deepEqual(quickFor("FAMILIA_TUTOR"),["dashboard","family","passport","nutrition"]);
assert.deepEqual(quickFor("JUGADOR"),["dashboard","player360","passport","training"]);
assert.equal(mobileNavigationV95([{items:[{key:"games",disabled:true}]}]).quick.length,0);
const allProducts=["TEAMS","COACHES","PLAYERS","FAMILIES"];
for(let mask=0;mask<16;mask++){
 const {groups,quick,drawer}=previewLicenseMenus(allProducts.filter((_,i)=>mask&(1<<i)));
 const desktop=groups.flatMap(g=>g.items.map(i=>i.key));
 const mobile=[...quick.map(i=>i.key),...drawer.flatMap(g=>g.items.map(i=>i.key))];
 assert.equal(quick.length<=4,true);
 assert.equal(mobile.length,new Set(mobile).size);
 assert.deepEqual([...mobile].sort(),[...desktop].sort());
}
for(const lang of ["ca","en","fr"])assert.deepEqual(Object.keys(LICENSE_PREVIEW_V95[lang]),Object.keys(LICENSE_PREVIEW_V95.es));
console.log("MOBILE_LICENSE_NAVIGATION_V95_OK");
