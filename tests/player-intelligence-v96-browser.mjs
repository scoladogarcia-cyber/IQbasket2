/** Browser QA bundles the real panel and renderer into an intercepted fixture.
 * For local Chromium: IQ_CHROMIUM=/path/to/chromium node tests/player-intelligence-v96-browser.mjs
 * Requires playwright-core and installed project dependencies; no remote data or dev server.
 */
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { build } from "esbuild";
const bundle=await build({stdin:{contents:'export {Player360BenchmarkPanelV58} from "./views/player360/Player360BenchmarkPanelV58.js"; export {mountPersonalIntelligence} from "./views/player360/PlayerIntelligenceRenderer.js";',resolveDir:process.cwd()},bundle:true,format:"esm",platform:"browser",write:false,external:["https://*"]});

const browser=await chromium.launch({executablePath:process.env.IQ_CHROMIUM||undefined,headless:true,args:["--no-sandbox"]});
try{
 for(const width of [375,768,1280]){
  const page=await browser.newPage({viewport:{width,height:800},locale:"es-ES"});
  const failures=[];page.on("pageerror",e=>failures.push(e.message));
  const origin="http://iqbasket.test";
  await page.route("**/benchmark-smoke.js",r=>r.fulfill({contentType:"application/javascript",body:bundle.outputFiles[0].text}));
  await page.route("**/benchmark-smoke",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><main style="width:100%;max-width:900px;margin:auto" id="root"></main><section id="private"></section>'}));
  // Supabase CDN isn't required by the projection; the mock service is installed below.
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm",r=>r.fulfill({contentType:"application/javascript",body:'export function createClient(){return {auth:{}};}'}));
  await page.goto(origin+"/benchmark-smoke");
  await page.evaluate(async()=>{
    const {Player360BenchmarkPanelV58,mountPersonalIntelligence}=await import("/benchmark-smoke.js");
    const players=Array.from({length:6},(_,i)=>({id:"p"+i,primary_position:i<5?"SG":"C"}));
    const games=Array.from({length:6},(_,i)=>({id:"g"+i,date:`2026-${i<3?"10":"11"}-0${i+1}`}));
    const rows=players.flatMap((p,i)=>games.map(g=>({player_id:p.id,game_id:g.id,date:g.date,minutes:20,points:(i+1)*2,off_reb:1,def_reb:2,assists:i,steals:1,blocks_made:0,turnovers:i,fg2_made:i,fg2_attempted:10,fg3_made:0,fg3_attempted:1,ft_made:0,ft_attempted:0,fouls_committed:1,fouls_drawn:1,blocks_received:0})));
    const panel=new Player360BenchmarkPanelV58({});
    panel.service.load=async()=>({players,player:players[2],games,rows,network:[]});
    await panel.mount(document.getElementById("root"));
    mountPersonalIntelligence(document.getElementById("private"),rows.filter(r=>r.player_id==="p2"),"es");
  });
  const result=page.locator("[data-intel-output]");
  await result.locator(".iq-intel-grid").waitFor();
  assert.equal(await result.locator(".iq-intel-grid article").count(),11);
  await page.locator('select[name="metric"]').selectOption("PTS_PER40");
  await page.locator('select[name="cohort"]').selectOption("position");
  await page.locator("form button[type=submit]").click();
  assert.equal(await result.locator(".iq-intel-grid article").count(),1);
  assert.match(await result.innerText(),/P50/);
  await page.locator('input[name="from"]').fill("2026-11-01");
  await page.locator('input[name="to"]').fill("2026-11-30");
  await page.locator("form button[type=submit]").click();
  assert.match(await result.innerText(),/Partidos del equipo: 3/);
  await page.locator('input[name="to"]').fill("2026-10-01");
  await page.locator("form button[type=submit]").click();
  assert.match(await page.locator("[data-intel-error]").innerText(),/fecha/);
  await page.locator("form button[type=reset]").click();
  assert.equal(await result.locator(".iq-intel-grid article").count(),11);
  const radar=page.locator("details").filter({hasText:"Perfil de percentiles"});
  await radar.locator("summary").click();
  assert.ok(await radar.locator("svg polygon").count()>=5);
  await page.locator("[data-personal-intel-metric]").selectOption("REB_PER40");
  assert.ok(await page.locator("[data-personal-intel-plot] svg").count()>=2);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true,`horizontal overflow at ${width}px`);
  assert.deepEqual(failures,[]);
  console.log("PLAYER_INTELLIGENCE_BROWSER_OK",width);
  await page.close();
 }
}finally{await browser.close();}
