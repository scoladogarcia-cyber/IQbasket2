/**
 * @fileoverview Deterministic, read-only iPhone Dashboard locale regression.
 * Tests the actual rendered view and four language switches in a single session.
 */
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { installBrowserNetworkStubs } from "./browser-test-support.mjs";

const BASE_URL=process.env.DASHBOARD_I18N_BASE_URL||"http://127.0.0.1:4173/";
const browser=await chromium.launch({headless:true});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await installBrowserNetworkStubs(page);
  await page.goto(BASE_URL,{waitUntil:"domcontentloaded"});
  await page.waitForFunction(()=>Boolean(window.iqApp),null,{timeout:20000});
  const {rows:results,netTitle,netLabels,axisFont,leaderTitle,contrast}=await page.evaluate(async()=>{
    const {DataStore}=await import("/services/DataStore.js");
    const {TranslationStore}=await import("/services/TranslationStore.js");
    const {SeasonDashboardView}=await import("/views/SeasonDashboardView.js");
    const {StatsEngine}=await import("/engine/StatsEngine.js");
    const teamId="11111111-1111-4111-8111-111111111111";
    DataStore.getActiveTeamId=()=>teamId;
    DataStore.getActiveSeasonContext=()=>({team_id:teamId,team_season_id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",name:"2026/2027"});
    DataStore.getActiveSeasonDisplayName=()=>"2026/2027";
    DataStore.getTeamById=()=>({id:teamId,name:"Club de Prova",category:"Cadete Masculino",competition:"B1"});
    const game={id:"22222222-2222-4222-8222-222222222222",date:"2026-10-18",opponent:"Rival de Prova",team_score:68,opponent_score:55,status:"COMPLETED",venue:"home"};
    DataStore.getGamesForActiveSeason=()=>[game];
    DataStore.getSeasonParticipantPlayers=()=>[];
    DataStore.getPlayerGameStats=()=>[];
    DataStore.getGamePeriodScores=()=>[];
    StatsEngine.calculateTeamDashboardKPIs=()=>({wins:1,losses:0,ppg:68,oppPpg:55,diffPpg:13,ortg:80,drtg:null,netRtg:null,pace:null,efg:null,tovPct:null});
    const container=document.createElement("div");container.id="dashboard-i18n-fixture";document.body.appendChild(container);
    const view=new SeasonDashboardView(null,{canPreview:()=>false});
    const rows={};
    for(const code of ["es","ca","en","fr"]){
      await TranslationStore.setLanguage(code);
      await view.render(container,teamId);
      rows[code]={
        trend:container.querySelector(".clean-chart-header > span")?.textContent?.trim(),
        trendLabels:container.querySelector(".chart-x-labels")?.textContent?.trim(),
        kpis:[...container.querySelectorAll(".kpi-top-label > span")].map(x=>x.textContent.trim()),
        header:container.querySelector(".dash-meta-line")?.textContent?.trim(),
        table:container.querySelector(".clean-table-title")?.textContent?.trim(),
        action:container.querySelector(".clean-análisis-link")?.textContent?.trim(),
        audit:container.querySelector("#btn-sync-data")?.textContent?.trim(),
        team:container.querySelector(".dash-main-title")?.textContent?.trim(),
        category:container.querySelector(".dash-category-badge")?.textContent?.trim()
      };
    }
    await TranslationStore.setLanguage("en");
    game.off_rating=110;
    game.def_rating=90;
    await view.render(container,teamId);
    const netTitle=container.querySelector(".clean-chart-header > span")?.textContent?.trim();
    const netLabels=container.querySelector(".rating-chart-labels")?.textContent?.trim();
    const axisFont = parseFloat(getComputedStyle(container.querySelector(".rating-chart-axis > span")).fontSize);
    container.querySelector("#player-valuation-toggle").click();
    for (let attempt=0; attempt<30 && !container.querySelector(".purple-card-title")?.textContent.includes("FIBA (EFF)"); attempt++) {
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    const button=container.querySelector("#player-valuation-toggle");
    const color=getComputedStyle(button).color;
    const background=getComputedStyle(button).backgroundColor;
    const luminance=rgb=>rgb.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((acc,v,i)=>acc+v*[.2126,.7152,.0722][i],0);
    const l=[luminance(color),luminance(background)].sort((a,b)=>b-a);
    return {rows,netTitle,netLabels,axisFont,leaderTitle:container.querySelector(".purple-card-title").textContent,contrast:(l[0]+.05)/(l[1]+.05)};
  });
  assert.match(netTitle,/net rating trend/i);
  assert.match(netLabels,/20/);
  assert.ok(axisFont <= 10);
  assert.match(leaderTitle,/FIBA \(EFF\)/);
  assert.ok(contrast>=4.5,`Valuation toggle contrast: ${contrast}`);
  const labels={
    es:["Partidos jugados","Últimos partidos","Auditar estadísticas"],
    ca:["Partits jugats","Últims partits","Auditar estadístiques"],
    en:["Games played","Recent games","Audit statistics"],
    fr:["Matchs joués","Derniers matchs","Auditer les statistiques"]
  };
  for(const [lang,[kpi,table,audit]] of Object.entries(labels)){
    const row=results[lang];
    assert.ok(row?.kpis?.length>0,lang+" dashboard missing");
    assert.equal(row.kpis[0].toLocaleLowerCase(lang),kpi.toLocaleLowerCase(lang),lang+" KPI");
    assert.equal(row.table.toLocaleLowerCase(lang),table.toLocaleLowerCase(lang),lang+" table");
    assert.ok(row.audit.includes(audit),lang+" audit");
    assert.equal(row.team,"Club de Prova","Team names must not be translated");
  }
  assert.match(results.es.trend,/diferencial de puntos/i);
  assert.match(results.en.trend,/point differential/i);
  assert.match(results.fr.trend,/écart de points/i);
  assert.match(results.ca.trend,/diferencial de punts/i);
  for (const row of Object.values(results)) assert.match(row.trendLabels,/13/);
  assert.ok(!results.ca.kpis.some(k=>["PARTIDOS JUGADOS","VICTORIAS"].includes(k)));
  assert.equal(results.es.category,"Cadete Masculino");
  assert.equal(results.ca.category,"Cadet · masculí");
  assert.equal(results.en.category,"Cadet · boys");
  assert.equal(results.fr.category,"Cadet · garçons");
  assert.ok(results.ca.header.includes("partits"),"Catalan game count");
  assert.ok(results.en.action.includes("Analysis"),"English game action");
  assert.ok(results.fr.header.includes("matchs"),"French game count");
  // Reproduce production: render the real season dashboard inside the V95 shell.
  for(const width of [320,390,430,768,1280]){
    await page.setViewportSize({width,height:844});
    const geometry=await page.evaluate(async()=>{
      const {LayoutView}=await import("/views/LayoutView.js");
      const {SeasonDashboardView}=await import("/views/SeasonDashboardView.js");
      const {DataStore}=await import("/services/DataStore.js");
      const {TranslationStore}=await import("/services/TranslationStore.js");
      await TranslationStore.setLanguage("es");
      document.getElementById("dashboard-i18n-fixture")?.remove();
      document.getElementById("app").innerHTML=LayoutView.wrap("","dashboard","SUPERADMIN",null,null,true);
      const root=document.getElementById("dashboard-content-area");
      const view=new SeasonDashboardView(null,{canPreview:()=>true});
      await view.render(root,DataStore.getActiveTeamId());
      for(let attempt=0;attempt<50&&!root.querySelector('[data-decision-dashboard="team"]');attempt++)await new Promise(resolve=>setTimeout(resolve,30));
      if(!root.querySelector('[data-decision-dashboard="team"]'))throw Error("V101 team visual decision summary missing");
      const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};};
      const hub=rect(document.querySelector("[data-v95-experience-hub]"));
      const dash=rect(root.querySelector(".clean-dashboard-wrapper"));
      const advanced=root.querySelector("[data-v95-advanced-metrics]");
      const summary=advanced.querySelector("summary");
      const initiallyClosed=!advanced.open;
      const basic=[...root.querySelector(".kpi-cards-grid").querySelectorAll(".kpi-box-card")];
      const essentialCount=basic.length;
      const firstGrid=rect(root.querySelector(".kpi-cards-grid"));
      const basicCards=basic.map(rect);
      summary.click();
      const opened=advanced.open&&advanced.querySelectorAll(".kpi-box-card").length===6;
      const allCards=[...root.querySelectorAll(".kpi-box-card")].map(rect);
      return {hub,dash,firstGrid,basicCards,allCards,initiallyClosed,essentialCount,opened,ids:document.querySelectorAll("#dashboard-content-area").length,viewport:innerWidth};
    });
    assert.ok(geometry.hub.bottom<=geometry.dash.top+1,JSON.stringify(geometry));
    assert.ok(Math.abs(geometry.hub.width-geometry.dash.width)<2,JSON.stringify(geometry));
    assert.ok(geometry.dash.left>=-1&&geometry.dash.right<=geometry.viewport+1,JSON.stringify(geometry));
    assert.equal(geometry.ids,1);
    assert.equal(geometry.essentialCount,6);
    assert.ok(geometry.initiallyClosed&&geometry.opened);
    assert.ok(geometry.allCards.every(c=>c.left>=geometry.dash.left-1&&c.right<=geometry.dash.right+1&&c.width>0),JSON.stringify(geometry));
  }
  console.log("PASS V86/V95: real season dashboard layout, progressive metrics and four languages");
} finally { await browser.close(); }
