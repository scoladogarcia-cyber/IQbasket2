/** Real responsive family route component, anonymous lazy comparison, PDF policy and preview. */
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright-core";
import {build} from "esbuild";
import {fixture} from "./family-dashboard-v103.mjs";
const bundle=await build({stdin:{contents:'export {mountIndividualProgress} from "./views/commercial/IndividualProgressV94View.js";',resolveDir:process.cwd()},bundle:true,format:"esm",platform:"browser",write:false,external:["https://*"]});
const engine=process.env.IQ_BROWSER_ENGINE==="webkit"?webkit:chromium;
const browser=await engine.launch({executablePath:engine===chromium?process.env.IQ_CHROMIUM||undefined:undefined,headless:true,...(engine===chromium?{args:["--no-sandbox"]}:{})});
try{
 for(const width of [320,390,768,1280]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  const page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.route("**/family.js",r=>r.fulfill({contentType:"application/javascript",body:bundle.outputFiles[0].text}));
  await page.route("**/family",r=>r.fulfill({contentType:"text/html",body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:8px;font:14px system-ui}main{max-width:950px;margin:auto}.iq-pd-card{border:1px solid #d5deeb;border-radius:12px;padding:12px;min-width:0}.iq-pd-filters{display:flex;flex-wrap:wrap;gap:8px}.iq-pd-filters label{display:grid;min-width:0;max-width:100%}select,input{max-width:100%;min-width:0}</style><main></main>'}));
  await page.route("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm",r=>r.fulfill({contentType:"application/javascript",body:"export function createClient(){return {auth:{}};}"}));
  await page.goto("http://iqbasket.test/family");
  await page.evaluate(async history=>{
   const {mountIndividualProgress}=await import("/family.js");window.calls=[];window.allowed=true;
   const auth={can:()=>window.allowed,canPreview:()=>window.allowed,canAccessPlayer:()=>window.allowed,getAuthenticatedRole:()=>"FAMILIA_TUTOR"};
   const client={rpc:async(name)=>{
    window.calls.push(name);return {data:name==="iq_v94_individual_progress"?history:{allowed:true,metrics:[{code:"PIR_PER40",n:6,mean:17,median:18,q25:14,q75:21}]}};}};
   mountIndividualProgress(document.querySelector("main"),history,{profile:"FAMILIES",player:{player_id:"own",first_name:"Jugador",last_name:"Prueba"},client,auth,locale:"es"});
  },fixture);
  assert.match(await page.locator(".iq-f103-hero").innerText(),/13/);assert.match(await page.locator(".iq-f103-hero").innerText(),/23,6/);
  assert.equal(await page.locator("[data-family-screen][open]").count(),0);
  assert.deepEqual(await page.evaluate(()=>window.calls),[],"comparison must not fetch until opened");
  assert.doesNotMatch(await page.locator(".iq-family103").first().innerText(),/Se necesitan 6 partidos consecutivos/);
  assert.match(await page.locator(".iq-family103").first().innerText(),/Qué ha cambiado/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&Math.abs(visualViewport.width-innerWidth)<=2),true,"dashboard overflow "+width);
  await page.locator('[data-family-open="peer"]').click();
  await page.locator('[data-family-screen="peer"] .iq-ri').waitFor();
  assert.match(await page.locator('[data-family-screen="peer"]').innerText(),/17/);
  assert.equal(await page.locator('[data-family-screen="peer"] .iq-ri-trend').count(),0);
  assert.equal(await page.locator('[data-family-screen="peer"]').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true,"peer overflow "+width);
  await page.locator('[data-family-screen="peer"] [data-family-close]').click();
  await page.locator('[data-family-open="halves"]').click();assert.match(await page.locator('[data-family-screen="halves"]').innerText(),/Primera mitad: 4 · Segunda mitad: 5/);
  await page.locator('[data-family-screen="halves"] [data-family-close]').click();
  await page.locator('[data-family-open="details"]').click();
  await page.locator('[data-progress-metric]').selectOption("rebounds");
  await page.locator('[data-family-screen="details"][open]').waitFor();
  assert.match(await page.locator('[data-family-screen="details"]').innerText(),/Balones recuperados/);
  await page.locator('[data-personal-intel-metric]').selectOption("PIR_PER40");
  assert.match(await page.locator('[data-private-intelligence]').innerText(),/40/);
  const geometry=await page.locator('[data-family-screen="details"]').evaluate(e=>({width:e.clientWidth,scroll:e.scrollWidth,overflow:[...e.querySelectorAll("*")].filter(x=>x.getBoundingClientRect().right>e.getBoundingClientRect().right+1&&x.getBoundingClientRect().width>0&&!x.closest(".iq-progress-table,.iq-intel-table,.iq-ri-scroll")).slice(0,8).map(x=>[x.tagName,x.className?.baseVal??x.className,Math.round(x.getBoundingClientRect().width)])}));
  assert.ok(geometry.scroll<=geometry.width+1,"detail overflow "+width+" "+JSON.stringify(geometry));
  await page.locator('[data-family-screen="details"] [data-family-close]').click();
  await page.locator("[data-family-export]").click();
  await page.frameLocator('dialog[open] iframe').getByRole("heading",{name:"Informe familiar de evolución"}).waitFor();
  assert.ok((await page.evaluate(()=>window.calls)).includes("iq_v94_individual_progress"));
  await page.evaluate(()=>window.allowed=false);
  await page.getByRole("button",{name:"Abrir PDF / imprimir"}).click();
  assert.equal(context.pages().length,1,"revoked export must not open");
  await page.getByRole("button",{name:"Cerrar",exact:true}).click();
  await page.evaluate(()=>window.allowed=true);
  await page.locator("[data-family-export]").click();
  await page.frameLocator('dialog[open] iframe').getByRole("heading",{name:"Informe familiar de evolución"}).waitFor();
  const [popup]=await Promise.all([context.waitForEvent("page"),page.getByRole("button",{name:"Abrir PDF / imprimir"}).click()]);
  await popup.getByRole("heading",{name:"Informe familiar de evolución"}).waitFor();
  assert.match(await popup.locator("body").innerText(),/23,6/);
  assert.deepEqual(errors,[]);
  console.log("FAMILY_DASHBOARD_V103_BROWSER_OK",width);
  await context.close();
 }
}finally{await browser.close();}
