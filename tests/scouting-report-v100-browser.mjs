import assert from "node:assert/strict";
import { chromium,webkit } from "playwright-core";
import { build } from "esbuild";
import {buildScoutingReport} from "../domain/stats/ScoutingReport.js";
import {buildPlayerReportIntelligence} from "../domain/stats/PlayerReportIntelligence.js";
import {renderScoutingReport} from "../views/reports/ScoutingReportRenderer.js";

const bundle=await build({stdin:{contents:`export {showPreparedReport} from "./views/reports/PreparedReportPreview.js";export {mountPrivatePeerReview} from "./views/commercial/PrivatePeerReview.js";`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"browser",write:false,external:["https://*"]});
const players=Array.from({length:7},(_,i)=>({id:"p"+i,first_name:i?"No divulgar "+i:"Jugador",last_name:i?"":"Prueba",primary_position:"PG",height_cm:178,jersey:0}));
const games=Array.from({length:9},(_,i)=>({id:"g"+i,date:"2026-10-"+(10+i),play_state:"FINISHED",team_season_id:"ts",opponent:"Rival "+i}));
const stat=(p,g,i,j)=>({player_id:p.id,game_id:g.id,date:g.date,team_season_id:"ts",season_id:"s1",minutes:20+j%3,points:i*2+j%3,fg2_made:i,fg2_attempted:9,fg3_made:0,fg3_attempted:3,ft_made:j%3,ft_attempted:3,off_reb:1,def_reb:2,assists:i,steals:1,blocks_made:0,blocks_received:0,turnovers:i,fouls_committed:1,fouls_drawn:0});
const stats=players.flatMap((p,i)=>games.map((g,j)=>stat(p,g,i,j))),player=players[0],own=stats.filter(r=>r.player_id==="p0");
const history={allowed:true,seasons:[{team_season_id:"ts",season_id:"s1",team_name:"Equipo actual",season_name:"2026/27",season_start:"2026-09-01",game_access:true,training_access:true},{team_season_id:"old",season_id:"s0",team_name:"Equipo anterior",season_name:"2025/26",season_start:"2025-09-01",game_access:true}],games:[...own,...own.map(g=>({...g,game_id:"old"+g.game_id,team_season_id:"old",season_id:"s0"}))],training:[{team_season_id:"ts",training_session_id:"train",attendance_status:"PRESENT",minutes:60}]};
const peers=[{code:"PTS_PER40",n:6,mean:14,median:14,q25:8,q75:20}];
const intelligence=buildPlayerReportIntelligence({player,games,stats,peerIds:players.map(p=>p.id)});
const report=buildScoutingReport({player,games,stats,intelligence,history,teamName:"Equipo",seasonName:"2026/27",category:"Cadete"});
const executive=renderScoutingReport(report),detailed=renderScoutingReport(report,{detailed:true});
const engine=process.env.IQ_BROWSER_ENGINE==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:process.env.IQ_CHROMIUM||undefined,headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
try{
 for(const width of [390,1100]){
  const context=await browser.newContext({viewport:{width,height:820},isMobile:width===390,hasTouch:width===390});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/scout.js",r=>r.fulfill({contentType:"application/javascript",body:bundle.outputFiles[0].text}));
  await page.route("**/scout",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main style="width:100%;margin:auto"><button id="generate">Exportar</button><div id="view"></div><div id="private"></div></main>'}));
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm",r=>r.fulfill({contentType:"application/javascript",body:'export function createClient(){return {auth:{}};}' }));
  await page.goto("http://iqbasket.test/scout");
  await page.evaluate(async({executive,detailed,history,player,peers})=>{
    const {showPreparedReport,mountPrivatePeerReview}=await import("/scout.js");
    window.testAllowed=true;
    document.querySelector("#view").innerHTML=executive;
    document.querySelector("#generate").addEventListener("click",()=>showPreparedReport({title:"IQBasket Scouting",html:detailed,host:document.querySelector("#generate"),authorize:()=>({allowed:window.testAllowed})}));
    const auth={can:()=>window.testAllowed,canPreview:()=>window.testAllowed,canAccessPlayer:pid=>window.testAllowed&&pid==="p0",getAuthenticatedRole:()=>"FAMILIA_TUTOR"};
    const client={rpc:async name=>({data:name==="iq_v94_individual_progress"?history:{allowed:true,metrics:peers}})};
    mountPrivatePeerReview(document.querySelector("#private"),{auth,client,history,player,mode:"FAMILIES"});
  },{executive,detailed,history,player,peers});
  await page.locator("#view .iq-scout").waitFor();
  await page.locator("#private .iq-ri").waitFor();
  assert.equal(await page.locator("#view .iq-scout-page").count(),2);
  assert.doesNotMatch(await page.locator("#view").innerText(),/No divulgar/);
  const dimensions=await page.evaluate(w=>({
    scroll:document.documentElement.scrollWidth,visual:visualViewport.width,
    overflow:[...document.querySelectorAll("body *")].filter(el=>el.getBoundingClientRect().right>w+1&&!el.closest(".iq-scout-scroll,.iq-intel-table,.iq-ri-scroll")).slice(0,12).map(el=>[el.tagName,el.className?.baseVal??el.className,Math.round(el.getBoundingClientRect().right)])
  }),width);
  assert.ok(dimensions.scroll<=width+1&&Math.abs(dimensions.visual-width)<=2,`No viewport zoom at ${width}px: ${JSON.stringify(dimensions)}`);
  await page.locator("#generate").click();
  await page.frameLocator("dialog iframe").getByRole("heading",{name:"Detalle y trazabilidad"}).waitFor();
  const [popup]=await Promise.all([context.waitForEvent("page"),page.getByRole("button",{name:"Abrir PDF / imprimir"}).click()]);
  await popup.getByRole("heading",{name:"Perfil de juego y evolución"}).waitFor();
  assert.match(popup.url(),/^blob:/);
  const paper=await popup.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth,visual:visualViewport.width}));
  assert.ok(paper.scroll<=paper.viewport+1,`PDF page must not overflow its actual viewport: ${JSON.stringify(paper)}`);
  if(engine===chromium&&width===1100&&process.env.IQ_SCOUT_PDF){
    // Use real print CSS; save a local synthetic diagnostic only, never production data.
    await popup.pdf({path:process.env.IQ_SCOUT_PDF,preferCSSPageSize:true,printBackground:true});
    await popup.screenshot({path:process.env.IQ_SCOUT_PDF+".png",fullPage:true});
  }
  if(engine===chromium&&width===1100&&process.env.IQ_SCOUT_EXEC_PDF){
    const execPage=await context.newPage();
    await execPage.setContent(await popup.content());
    await execPage.locator(".iq-scout-page").last().evaluate(el=>el.remove());
    await execPage.pdf({path:process.env.IQ_SCOUT_EXEC_PDF,preferCSSPageSize:true,printBackground:true});
    await execPage.close();
  }
  await popup.close();
  await page.getByRole("button",{name:"Cerrar"}).click();
  await page.locator('#private select[name="game"]').selectOption("g0");
  await page.locator("#private .iq-ri").waitFor();
  await page.getByRole("button",{name:"Informe profesional de scouting"}).click();
  const frame=page.frameLocator("dialog iframe");
  await frame.getByRole("heading",{name:"Perfil de juego y evolución"}).waitFor();
  const privateText=await frame.locator(".iq-scout").innerText();
  assert.match(privateText,/2026\/27/);assert.doesNotMatch(privateText,/No divulgar/);
  await page.evaluate(()=>window.testAllowed=false);
  await page.getByRole("button",{name:"Abrir PDF / imprimir"}).click();
  assert.equal(context.pages().length,1,"Revocation prevents opening private report");
  await page.getByRole("button",{name:"Cerrar"}).click();
  assert.deepEqual(errors,[]);
  console.log("SCOUTING_V100_BROWSER_OK",width);
  await context.close();
 }
}finally{await browser.close();}
