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
   const auth={getEffectiveRole:()=>"ADMIN",getAuthenticatedRole:()=>"ADMIN",getCurrentUser:()=>({id:"coach"}),can:()=>true,canPreview:()=>true,canAccessTeam:()=>true};
   // Real adapter with deterministic RLS-shaped fixture. No remote calls or writes.
   const calls=[]; let familyLinks=[p], allowAdvanced=true, superadmin=false;
   const directory=[p,...Array.from({length:24},(_,i)=>({id:"p"+(i+2),first_name:"Player "+(i+2),last_name:"Test"}))];
   const client={from:(table)=>{const q={select:()=>q,eq:()=>q,in:()=>q,order:()=>q,gte:()=>q,lte:()=>q,range:async()=>({data:table==="players"?directory:table==="roster_memberships"?[{id:"m1",team_season_id:"season"}]:table==="player_game_stats"?[{id:"st1",game_id:"g",player_id:"p1",minutes:30}]:table==="games"?[{id:"g",team_id:"team",team_season_id:"season",game_date:"2026-11-01",play_state:"FINISHED",status:"Finalizado",team_score:0,opponent_score:12}]:[{training_session_id:"s",session_date:"2026-11-01",session_status:"COMPLETED",attendance_status:"PRESENT",participated_minutes:30,duration_minutes:60,accredited_minutes:30}],error:null})};return q;},rpc:async(name,params)=>{
    calls.push({name,params});
    if(name==="iq_v32_family_list_players")return {data:familyLinks};
    if(name==="iq_v3_is_global_superadmin")return {data:superadmin};
    if(name==="iq_v92_dashboard_preferred_player")return {data:"p1"};
    if(name==="iq_saas_entitlement_check")return {data:{allowed:params?.p_subject_id==="p1"||(params?.p_subject_id==="team"&&allowAdvanced)}};
    if(params?.p_player_id!=="p1")throw Error("unexpected identity");
    if(name==="iq_v94_individual_progress")return {data:{allowed:true,seasons:[{season_id:"old-global",team_season_id:"old",season_name:"2025/26",season_start:"2025-09-01",team_name:"Previous team",game_access:true,training_access:true},{season_id:"current-global",team_season_id:"season",season_name:"2026/27",season_start:"2026-09-01",team_name:"Test team",game_access:true,training_access:true}],games:[{game_id:"old-g",season_id:"old-global",date:"2025-11-01",minutes:20,points:4,off_reb:1,def_reb:2},{game_id:"g",season_id:"current-global",date:"2026-11-01",minutes:30,points:6,off_reb:1,def_reb:4}],training:[{training_session_id:"tr",season_id:"current-global",date:"2026-11-01",attendance_status:"PRESENT",minutes:30}]}};
    if(name==="iq_v91_family_dashboard_period")return {data:{allowed:true,seasons:[{team_season_id:"season",team_name:"Test team",season_name:"2026/27"}],competition:{games:4,minutes:50},training:{sessions:2,accredited_minutes:30,attendance_pct:100},recent_games:[{date:"2026-11-01",minutes:0}],upcoming:[{session_date:"2026-12-01",title:"Test session"}]}};
    if(name==="iq_v16_family_development_cycle")return {data:{allowed:true,current_cycle:{actions:[{title:"Shared goal",status:"COMPLETED"}]}}};
    if(name==="iq_v16_development_cycle_capabilities")return {data:{can_view:true}};
    if(name==="iq_v16_development_cycle_snapshot")return {data:{current_cycle:{actions:[{title:"Player goal",status:"COMPLETED"}]}}};
    if(name==="iq_v70_family_passport_brief")return {data:{training_access:true,training:{accredited_minutes:30},evaluation_access:false}};
    if(name==="iq_v4_player_passport_snapshot")return {data:{allowed:true,evaluations:[]}};
    throw Error(name);
   }};
   const store={getActiveTeamId:()=>"team",getAllTeamSeasonContexts:async()=>[{team_id:"team",team_season_id:"season"}],getActiveSeasonContext:()=>({team_season_id:"season"}),getTeamById:()=>({name:"Test team"}),getActiveSeasonDisplayName:()=>"2026/27",getGames:()=>[{id:"g",team_id:"team",team_season_id:"season",date:"2026-11-01",status:"FINISHED",team_score:0,opponent_score:12}],getPlayerGameStats:()=>[],getSeasonParticipantPlayers:()=>[p]};
   const fixture=new PackageDashboardService(auth,scope,{client,store});
   fixture.gameRows=async(table)=>table==="game_events"?[{id:"ev1",game_id:"g",player_id:"p1",action_type:"fg2_made",made:true,points:2,coord_x:50,coord_y:20}]:[];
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
      if(id==="FAMILIES"||id==="PLAYERS"){
       const season=host.querySelector("[data-progress-form] [name=seasonId]");
       if(!season||season.value!=="current-global"||season.options.length!==3)throw Error("V94 season selector missing");
       if(!host.querySelector("[data-individual-progress]").textContent.includes("30"))throw Error("V94 season totals missing");
       season.value="old-global";season.dispatchEvent(new Event("change",{bubbles:true}));
       if(!host.querySelector("[data-individual-progress]").textContent.includes("20"))throw Error("V94 historical season filter missing");
       const compare=host.querySelector("[name=compareId]");compare.value="current-global";compare.dispatchEvent(new Event("change",{bubbles:true}));
       if(host.querySelectorAll(".iq-progress svg circle").length<2)throw Error("V94 comparison chart missing");
       const metric=host.querySelector("[data-progress-metric]");metric.value="rebounds";metric.dispatchEvent(new Event("change",{bubbles:true}));
       if(!host.querySelector(".iq-progress svg"))throw Error("V94 rebounds chart missing");
      }
      if(!host.querySelector('[data-decision-dashboard]'))throw Error("V101 visual decision summary missing: "+id);
      result.push({id,locale,title:host.querySelector("h1")?.textContent,expected:PACKAGE_DASHBOARD_LOCALES[locale][id.toLowerCase()],kpis:host.querySelectorAll(".iq-pd-kpi").length,overflow:document.documentElement.scrollWidth>innerWidth+1,unsafe:!!host.querySelector("img"),text:host.textContent.includes(PACKAGE_DASHBOARD_LOCALES[locale].unavailable)});
     }
    }
    const denied={...auth,can:permission=>permission!==PACKAGE_READ.PLAYERS};
    await renderPackageHome(host,"package-players",denied,scope);
    const blocked=!host.querySelector("[data-package-dashboard]");
    let rejected=false;try{await original.call(fixture,"FAMILIES",{playerId:"unlinked"}).then(r=>{rejected=r.empty===true;});}catch{rejected=true;}
    await original.call(fixture,"FAMILIES",{playerId:"p1",familySeasonId:"season",from:"2026-10-01",to:"2026-11-30"});
    const periodCall=calls.filter(c=>c.name==="iq_v91_family_dashboard_period").at(-1);
    const coach=await original.call(fixture,"COACHES",{coachScope:"mine"});
    const team=await original.call(fixture,"TEAMS",{});
    const player=await original.call(fixture,"PLAYERS",{playerId:"p1"});
    allowAdvanced=false;
    const basic=await original.call(fixture,"TEAMS",{});
    familyLinks=[];
    const unlinked=await original.call(fixture,"FAMILIES",{});
    const savedAuth=fixture.auth;
    const admin={...auth,getAuthenticatedRole:()=>"SUPERADMIN",getEffectiveRole:()=>"SUPERADMIN"};
    fixture.auth=admin;superadmin=true;
    const review=await original.call(fixture,"FAMILIES",{});
    const rejectedReview=await original.call(fixture,"FAMILIES",{playerId:"other"});
    fixture.auth=savedAuth;superadmin=false;
    return {result,blocked,rejected,periodCall,coachMinutes:coach.minutes,located:team.shots?.located,playerMinutes:player.training?.minutes,teamGames:team.games,basic:basic.basicOnly&&basic.games===1&&basic.shots===null,unlinked:unlinked.noFamilyLink,review:review.review===true&&review.player?.player_id==="p1"&&review.objectives===null&&review.players.length===25,rejectedReview:rejectedReview.empty===true};
   }finally{PackageDashboardService.prototype.load=original;PackageDashboardService.prototype.activeScope=originalScope;}
  });
  for(const row of result.result){assert.equal(row.title,row.expected);assert.ok(row.kpis>=4,JSON.stringify(row));assert.equal(row.overflow,false);assert.equal(row.unsafe,false);assert.equal(row.text,false);}
  assert.equal(result.blocked,true);assert.equal(result.rejected,true);assert.equal(result.coachMinutes,60);assert.equal(result.located,1);assert.equal(result.playerMinutes,30);assert.equal(result.teamGames,1);assert.equal(result.basic,true,"basic team");assert.equal(result.unlinked,true,"unlinked family");assert.equal(result.review,true,"global superadmin directory and preferred athlete");assert.equal(result.rejectedReview,true,"unknown athlete");assert.deepEqual(result.periodCall.params,{p_player_id:"p1",p_team_season_id:"season",p_from:"2026-10-01",p_to:"2026-11-30"});
  await page.close();
 }
}finally{await browser.close();}
console.log("PACKAGE_DASHBOARDS_BROWSER_OK");
