import assert from "node:assert/strict";
import {chromium} from "@playwright/test";
import {installBrowserNetworkStubs} from "./browser-test-support.mjs";
const browser=await chromium.launch({headless:true});
try {
 for(const width of [390,820,1280]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await installBrowserNetworkStubs(page);await page.goto("http://127.0.0.1:4173/");
  await page.waitForFunction(()=>Boolean(window.iqApp));
  const result=await page.evaluate(async()=>{
   const {renderPackageHome}=await import("/views/commercial/PackageHomeView.js");
   const {PackageDashboardService,PACKAGE_READ}=await import("/services/commercial/PackageDashboardService.js");
   const {TranslationStore}=await import("/services/TranslationStore.js");
   const {I18n}=await import("/services/I18nService.js");
   const {PACKAGE_DASHBOARD_LOCALES}=await import("/locales/packageDashboardsV91.js");
   const host=document.createElement("div");document.body.replaceChildren(host);
   const scope={teamId:"team",teamSeasonId:"season",teamName:"Test team",seasonName:"2026/27"};
   const p={id:"p1",player_id:"p1",first_name:"<img src=x onerror=alert(1)>",last_name:"Test"};
   const auth={getEffectiveRole:()=>"ADMIN",can:()=>true,canPreview:()=>true,canAccessTeam:()=>true};
   // Real adapter with deterministic RLS-shaped fixture. No remote calls or writes.
   const client={rpc:async(name,params)=>{
    if(name==="iq_v32_family_list_players")return {data:[p]};
    if(params?.p_player_id!=="p1")throw Error("unexpected identity");
    if(name==="iq_v33_family_player_passport")return {data:{career_totals:{games:4,minutes:50},recent_games:[{date:"2026-11-01",minutes:0}]}};
    if(name==="iq_v70_family_passport_brief")return {data:{training_access:true,training:{accredited_minutes:30},evaluation_access:false}};
    if(name==="iq_v4_player_passport_snapshot")return {data:{allowed:true,evaluations:[]}};
    throw Error(name);
   }};
   const store={getActiveTeamId:()=>"team",getActiveSeasonContext:()=>({team_season_id:"season"}),getTeamById:()=>({name:"Test team"}),getActiveSeasonDisplayName:()=>"2026/27",getGames:()=>[{id:"g",team_id:"team",team_season_id:"season",date:"2026-11-01",status:"FINISHED",team_score:0,opponent_score:12}],getPlayerGameStats:()=>[],getSeasonParticipantPlayers:()=>[p]};
   const fixture=new PackageDashboardService(auth,scope,{client,store});
   fixture.sessions=async()=>[{id:"s",session_date:"2026-11-01",status:"COMPLETED",duration_minutes:60,participants:[{player_id:"p1",attendance_status:"PRESENT",participated_minutes:30}]}];
   const original=PackageDashboardService.prototype.load,originalScope=PackageDashboardService.prototype.activeScope;
   PackageDashboardService.prototype.load=function(id,state){return original.call(fixture,id,state)};
   PackageDashboardService.prototype.activeScope=function(){return originalScope.call(fixture)};
   try{
    const result=[];
    for(const locale of ["es","ca","en","fr"]){
     await TranslationStore.setLanguage(locale);I18n.setLocale(locale);
     for(const id of ["TEAMS","COACHES","PLAYERS","FAMILIES"]){
      await renderPackageHome(host,"package-"+id.toLowerCase(),auth,scope);
      result.push({id,locale,title:host.querySelector("h1")?.textContent,expected:PACKAGE_DASHBOARD_LOCALES[locale][id.toLowerCase()],kpis:host.querySelectorAll(".iq-pd-kpi").length,overflow:document.documentElement.scrollWidth>innerWidth+1,unsafe:!!host.querySelector("img"),text:host.textContent.includes(PACKAGE_DASHBOARD_LOCALES[locale].unavailable)});
     }
    }
    const denied={...auth,can:permission=>permission!==PACKAGE_READ.PLAYERS};
    await renderPackageHome(host,"package-players",denied,scope);
    const blocked=!host.querySelector("[data-package-dashboard]");
    let rejected=false;try{await original.call(fixture,"FAMILIES",{playerId:"unlinked"}).then(r=>{rejected=r.empty===true;});}catch{rejected=true;}
    return {result,blocked,rejected};
   }finally{PackageDashboardService.prototype.load=original;PackageDashboardService.prototype.activeScope=originalScope;}
  });
  for(const row of result.result){assert.equal(row.title,row.expected);assert.ok(row.kpis>=4,JSON.stringify(row));assert.equal(row.overflow,false);assert.equal(row.unsafe,false);assert.equal(row.text,false);}
  assert.equal(result.blocked,true);assert.equal(result.rejected,true);
  await page.close();
 }
}finally{await browser.close();}
console.log("PACKAGE_DASHBOARDS_BROWSER_OK");
