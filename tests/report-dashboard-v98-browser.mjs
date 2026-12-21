/** Real browser interaction with the shipped components and delayed mock reads. */
import assert from "node:assert/strict";
import { chromium,webkit } from "playwright-core";
import { build } from "esbuild";
const bundle=await build({stdin:{contents:`export {showPreparedReport} from "./views/reports/PreparedReportPreview.js";export {mountDashboardPlayerReview} from "./views/commercial/DashboardPlayerReview.js";export {mountPrivatePeerReview} from "./views/commercial/PrivatePeerReview.js";export {BenchmarkService} from "./services/player360/BenchmarkService.js";`,resolveDir:process.cwd()},bundle:true,format:"esm",platform:"browser",write:false,external:["https://*"]});
const engine=process.env.IQ_BROWSER_ENGINE==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:process.env.IQ_CHROMIUM||undefined,headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
try{
 for(const width of [390,1100]){
  const context=await browser.newContext({viewport:{width,height:820},isMobile:width===390,hasTouch:width===390});
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/v98.js",r=>r.fulfill({contentType:"application/javascript",body:bundle.outputFiles[0].text}));
  await page.route("**/v98",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main style="width:100%;max-width:950px;margin:auto"><button id="generate">Exportar</button><div id="status"></div><div id="staff"></div><div id="private"></div></main>'}));
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm",r=>r.fulfill({contentType:"application/javascript",body:'export function createClient(){return {auth:{}};}'}));
  await page.goto("http://iqbasket.test/v98");
  await page.evaluate(async()=>{
    const {showPreparedReport,mountDashboardPlayerReview,mountPrivatePeerReview,BenchmarkService}=await import("/v98.js");
    const players=Array.from({length:7},(_,i)=>({id:"p"+i,first_name:"Jugador "+i,primary_position:"PG"}));
    const games=Array.from({length:4},(_,i)=>({id:"g"+i,date:"2026-10-"+(10+i),team_season_id:"ts",play_state:"FINISHED",opponent:"Rival "+i}));
    const rows=players.flatMap((p,i)=>games.map(g=>({player_id:p.id,game_id:g.id,date:g.date,team_season_id:"ts",minutes:20,points:2*i,fg2_made:i,fg2_attempted:9,fg3_made:0,fg3_attempted:3,ft_made:0,ft_attempted:0,off_reb:1,def_reb:2,assists:i,steals:1,blocks_made:0,blocks_received:0,turnovers:i,fouls_committed:1,fouls_drawn:0})));
    const auth={can:()=>true,canPreview:()=>true,getAuthenticatedRole:()=>"SUPERADMIN",getEffectiveRole:()=>"SUPERADMIN"};
    BenchmarkService.prototype.load=async({playerId})=>({players,player:players.find(p=>p.id===playerId),games,rows,network:[]});
    mountDashboardPlayerReview(document.querySelector("#staff"),{auth,client:{},teamId:"t",teamSeasonId:"ts",players});
    const client={rpc:async()=>({data:{allowed:true,metrics:[{code:"PTS_PER40",n:6,mean:14,median:14,q25:8,q75:20}]}})};
    mountPrivatePeerReview(document.querySelector("#private"),{client,history:{allowed:true,seasons:[{team_season_id:"ts",season_id:"s",team_name:"Equipo",season_name:"2026",game_access:true}],games:rows.filter(r=>r.player_id==="p0")},player:players[0],mode:"FAMILIES"});
    window.testAllowed=true;
    document.querySelector("#generate").addEventListener("click",async()=>{
      document.querySelector("#status").textContent="Preparando…";
      // iOS regression: the originating tab remains visible during the read.
      await new Promise(resolve=>setTimeout(resolve,150));
      showPreparedReport({title:"Informe de prueba",html:"<h1>Acta individual comprobada</h1><p>Datos completos</p>",host:document.querySelector("#generate"),authorize:()=>({allowed:window.testAllowed})});
    });
  });
  await page.locator("#staff .iq-ri").waitFor();
  await page.locator('#staff select[name="game"]').selectOption("g0");
  assert.match(await page.locator("#staff .iq-ri").innerText(),/1\/1 partidos/);
  await page.locator("#private .iq-ri").waitFor();
  await page.locator('#private select[name="game"]').selectOption("g0");
  assert.match(await page.locator("#private [data-private-peer-result]").innerText(),/media: 14/);
  assert.doesNotMatch(await page.locator("#private").innerText(),/Jugador 1|Jugador 2/);
  assert.equal(await page.evaluate(w=>document.documentElement.scrollWidth<=w+1&&Math.abs(visualViewport.width-w)<=2,width),true,`No viewport zoom/overflow at ${width}px`);
  await page.locator("#generate").click();
  assert.equal(context.pages().length,1,"No popup while read is pending");
  await page.locator("dialog[open]").waitFor();
  await page.frameLocator("dialog iframe").getByRole("heading",{name:"Acta individual comprobada"}).waitFor();
  await page.evaluate(()=>window.testAllowed=false);
  await page.getByRole("button",{name:"Abrir PDF / imprimir"}).click();
  assert.equal(context.pages().length,1,"Revocation prevents opening");
  await page.getByRole("button",{name:"Cerrar"}).click();
  await page.evaluate(()=>window.testAllowed=true);
  await page.locator("#generate").click();
  await page.locator("dialog[open]").waitFor();
  const [popup]=await Promise.all([context.waitForEvent("page"),page.getByRole("button",{name:"Abrir PDF / imprimir"}).click()]);
  await popup.getByRole("heading",{name:"Acta individual comprobada"}).waitFor();
  assert.match(popup.url(),/^blob:/);
  await popup.getByRole("button",{name:"Imprimir / Guardar PDF"}).waitFor();
  assert.deepEqual(errors,[]);
  console.log("REPORT_DASHBOARD_V98_BROWSER_OK",width);
  await context.close();
 }
}finally{await browser.close();}
