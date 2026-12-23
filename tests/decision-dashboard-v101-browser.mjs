/** Test actual new components, responsive containment, touch controls and missing-data behavior in real engines. */
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright-core';
import {build} from 'esbuild';
const bundle=await build({stdin:{contents:`export * from './views/commercial/DecisionDashboardV101View.js';`,resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',write:false,external:['https://*']});
const engine=process.env.IQ_BROWSER_ENGINE==='webkit'?webkit:chromium;
const browser=await engine.launch({executablePath:process.env.IQ_CHROMIUM||undefined,headless:true,...(engine===chromium?{args:['--no-sandbox']}:{})});
try{
 for(const width of [320,390,430,768,1280]){
  const context=await browser.newContext({viewport:{width,height:844},isMobile:width<500,hasTouch:width<500});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/dashboard.js',r=>r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}));
  await page.route('**/decision',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:8px;font-family:system-ui,sans-serif}main{max-width:950px;margin:auto}</style><main></main>'}));
  await page.goto('http://iqbasket.test/decision');
  await page.evaluate(async()=>{
   const v=await import('/dashboard.js'),root=document.querySelector('main');
   const results=Array.from({length:8},(_,i)=>({date:`2026-11-0${i+1}`,value:50+i*3,other:62-i,label:'Rival con nombre muy largo '+i}));
   const individual={games:8,selected:[{teams:['Equipo']}],averages:{minutes:20,points:10,rebounds:4,assists:3,pir:8},rows:results.map((r,i)=>({date:r.date,minutes:20,points:i,rebounds:4,assists:3,pir:i-2}))};
   const report={metrics:[{code:'PTS_PER40',eligible:true,label:'Puntos por 40 minutos',value:12,mean:10,median:9,sampleSize:5}],strengths:[],opportunities:[]};
   const shots={observed:4,shots:[{x:50,y:10,made:true,points:2},{x:50,y:10,made:false},{x:99,y:10,made:false}]};
   root.innerHTML=v.renderTeamDecision({games:8,results})+v.renderIndividualDecision(individual)+v.renderActivityDecision('COACHES',{sessions:4,attendance:75,pending:1,results,focuses:{SKILLS:3}},'es','Minutos',{SKILLS:'Técnica'})+v.renderPeerDecision(report)+v.renderShotDecision(shots)+v.renderLineupDecision([{names:['Jugador Uno','Jugador Dos','Jugador Tres','Jugador Cuatro','Jugador Cinco'],minutes:18,games:3,differential:-7}]);
   v.bindShotDecision(root);
  });
  await page.locator('[data-decision-dashboard="team"]').waitFor();
  assert.equal(await page.locator('[data-decision-dashboard]').count(),6);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&Math.abs(visualViewport.width-innerWidth)<=2),true,`viewport at ${width}`);
  assert.equal(await page.evaluate(()=>[...document.querySelectorAll('.iq-decision .dv-card')].every(e=>e.scrollWidth<=e.clientWidth+1)),true,`cards at ${width}`);
  const chart=page.locator('[data-decision-dashboard="team"] details');await chart.locator('summary').click();assert.equal(await chart.evaluate(e=>e.open),true);assert.match(await chart.innerText(),/Rival con nombre muy largo 7/);
  assert.equal(await page.locator('[data-dv-zone="accuracy"]').isVisible(),false);
  await page.getByRole('button',{name:'Acierto',exact:true}).click();assert.equal(await page.locator('[data-dv-zone="accuracy"]').isVisible(),true);assert.equal(await page.locator('[data-dv-zone="volume"]').isVisible(),false);assert.match(await page.locator('[data-dv-zone="accuracy"]').innerText(),/50%/);
  await page.getByRole('button',{name:'Puntos por tiro',exact:true}).click();assert.equal(await page.locator('[data-dv-zone="points"]').isVisible(),true);
  await page.getByRole('button',{name:'Intentos',exact:true}).click();assert.equal(await page.locator('[data-dv-zone="volume"]').isVisible(),true);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`expanded at ${width}`);
  assert.deepEqual(errors,[]);await context.close();console.log('DECISION_DASHBOARD_V101_BROWSER_OK',width);
 }
}finally{await browser.close();}
