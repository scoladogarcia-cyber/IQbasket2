import assert from "node:assert/strict";
import {chromium} from "@playwright/test";
import {installBrowserNetworkStubs} from "./browser-test-support.mjs";
const browser=await chromium.launch({headless:true});
try{
 for(const width of [320,390,430,768,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await installBrowserNetworkStubs(page);await page.goto("http://127.0.0.1:4173/");
  await page.waitForFunction(()=>Boolean(window.iqApp));
  for(const role of ["ADMIN","SUPERADMIN","ENTRENADOR","JUGADOR","FAMILIA_TUTOR","INVITADO"]){
   const state=await page.evaluate(async role=>{
    const {LayoutView}=await import("/views/LayoutView.js");
    const {TranslationStore}=await import("/services/TranslationStore.js");await TranslationStore.setLanguage("es");
    document.getElementById("app").innerHTML=LayoutView.wrap("","dashboard",role);LayoutView.bindMobileDrawerEvents();
    if(innerWidth<768)document.querySelector("#btn-mobile-more-toggle").click();
    const host=document.querySelector(innerWidth<768?"#mobile-more-drawer":"#app-sidebar");
    return {submenus:Object.fromEntries([...host.querySelectorAll("[data-package-id]")].map(e=>[e.dataset.packageId,[...e.querySelectorAll("a[data-route-key]")].map(a=>a.dataset.routeKey)])),ids:[...host.querySelectorAll("[data-package-id]")].map(e=>e.dataset.packageId),reports:host.querySelectorAll('a[href="#/reports"]').length,teamData:/datos del equipo/i.test(host.textContent),general:["team","players","games"].map(key=>({key,total:host.querySelectorAll(`[data-route-key="${key}"]`).length,group:host.querySelector(`[data-route-key="${key}"]`)?.closest("[data-nav-group]")?.dataset.navGroup})),logout:!!host.querySelector('[data-session-action="logout"]'),overflow:document.documentElement.scrollWidth>innerWidth+1};
   },role);
   assert.equal(state.ids.length,["ADMIN","SUPERADMIN"].includes(role)?4:0);assert.equal(state.reports,1);if(["ADMIN","SUPERADMIN"].includes(role)){
    assert.ok(state.teamData);
    const expected={TEAMS:["lineups","advanced","heatmap"],COACHES:["comparator","ask"],PLAYERS:["passport","nutrition"],FAMILIES:["family","family-advisor"]};
    for(const [id,keys] of Object.entries(expected)){
      for(const key of keys)assert.ok(state.submenus[id].includes(key),id+" "+key);
      const group=page.locator((width<768?"#mobile-more-drawer":"#app-sidebar")+' [data-package-id="'+id+'"]');
      const first=group.locator('a[data-route-key="'+keys[0]+'"]');
      assert.equal(await first.isVisible(),true);
      await group.locator("summary").click();assert.equal(await first.isVisible(),false);
      await group.locator("summary").click();assert.equal(await first.isVisible(),true);
    }
   }for(const item of state.general){assert.equal(item.total,1,item.key);assert.equal(item.group,"navigation.groups.general",item.key);}assert.ok(state.logout);assert.equal(state.overflow,false);
  }
  // Actual V95 visual mode: all existing profiles, desktop and mobile.
  for(const role of ["SUPERADMIN","ADMIN","ENTRENADOR","ANALISTA","PREPARADOR_FISICO","JUGADOR","FAMILIA_TUTOR","VISOR","INVITADO"]){
   const state=await page.evaluate(async role=>{
    const {LayoutView}=await import("/views/LayoutView.js");
    const {TranslationStore}=await import("/services/TranslationStore.js");await TranslationStore.setLanguage("es");
    const ids=role==="FAMILIA_TUTOR"?["FAMILIES"]:role==="JUGADOR"?["PLAYERS"]:[];
    document.getElementById("app").innerHTML=LayoutView.wrap('<section data-test-dashboard style="width:100%;height:380px"><h1>Dashboard de temporada</h1></section>',"dashboard",role,ids,null,true);
    LayoutView.bindMobileDrawerEvents();
    if(innerWidth<768)document.querySelector("#btn-mobile-more-toggle").click();
    const host=document.querySelector(innerWidth<768?"#mobile-more-drawer":"#app-sidebar");
    const quick=innerWidth<768?[...document.querySelectorAll(".mobile-nav-item[data-route-key]")]:[];
    const nav=[...host.querySelectorAll("a[data-route-key]"),...quick];
    const keys=nav.map(a=>a.dataset.routeKey);
    const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};};
    const hubRect=rect(document.querySelector("[data-v95-experience-hub]"));
    const dashRect=rect(document.querySelector("[data-test-dashboard]"));
    const cards=[...document.querySelectorAll("[data-v95-workspace]")].map(rect);
    return {hubRect,dashRect,cards,keys,locked:nav.filter(a=>a.classList.contains("disabled-link")).length,workspaces:[...document.querySelectorAll("[data-v95-workspace]")].map(a=>({id:a.dataset.v95Workspace,href:a.getAttribute("href")})),overflow:document.documentElement.scrollWidth>innerWidth+1,hub:!!document.querySelector("[data-v95-experience-hub]")};
   },role);
   assert.equal(new Set(state.keys).size,state.keys.length,role);
   assert.equal(state.locked,0,role);
   assert.equal(state.overflow,false,role);
   assert.ok(state.hub,role);
   assert.ok(state.hubRect.bottom<=state.dashRect.top+1,JSON.stringify(state));
   assert.ok(Math.abs(state.hubRect.left-state.dashRect.left)<2,JSON.stringify(state));
   assert.ok(Math.abs(state.hubRect.width-state.dashRect.width)<2,JSON.stringify(state));
   assert.ok(state.hubRect.left>=-1&&state.dashRect.right<=width+1,JSON.stringify(state));
   assert.ok(state.cards.every(c=>c.width>=80&&c.left>=state.hubRect.left&&c.right<=state.hubRect.right+1),JSON.stringify(state));
   if(role==="SUPERADMIN"||role==="ADMIN")assert.equal(state.workspaces.length,4,role);
   if(role==="FAMILIA_TUTOR")assert.ok(state.workspaces.some(w=>w.href==="#/package-families"));
   if(role==="JUGADOR")assert.ok(state.workspaces.some(w=>w.href==="#/package-players"));
  }
  await page.close();
 }
}finally{await browser.close();}
console.log("PACKAGE_NAVIGATION_UI_OK");
