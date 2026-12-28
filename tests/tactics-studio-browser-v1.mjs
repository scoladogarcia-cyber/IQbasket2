/** Browser smoke for the isolated preview, against a local static HTTP server. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,webkit} from '@playwright/test';
const base=process.env.TACTICS_PREVIEW_URL||'http://127.0.0.1:4173/tools/tactics-preview/';
const browsers=process.env.TACTICS_CHROMIUM_PATH?[chromium]:[chromium,webkit];
for(const engine of browsers){
 const browser=await engine.launch({headless:true,...(process.env.TACTICS_CHROMIUM_PATH?{executablePath:process.env.TACTICS_CHROMIUM_PATH,args:["--no-sandbox","--no-proxy-server"]}:{})});
 try {
  const page=await browser.newPage({viewport:{width:1366,height:900},acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  page.on('dialog',d=>d.accept());
  const field=s=>page.locator('[data-field='+s+']');
  const button=s=>page.getByRole('button',{name:s,exact:true});
  await page.goto(base);
  await page.waitForFunction(()=>document.querySelectorAll('[data-marker-id]').length===6);
  await button('Reproducir').click();
  await page.waitForFunction(()=>document.querySelector('[data-field=status]').textContent.includes('Fin de la secuencia'));
  await field('newTitle').fill('Prueba entrenador');await button('Nueva jugada').click();
  assert.equal(await field('title').inputValue(),'Prueba entrenador');
  await button('Defensor').click();const court=field('court');const bounds=await court.boundingBox();
  await court.click({position:{x:bounds.width*.45,y:bounds.height*.45}});
  assert.equal(await page.locator('[data-marker-id]').count(),7);
  await button('Mover').click();await field('marker').selectOption({index:1});
  await field('markerX').fill('6');await field('markerX').press('Tab');
  assert.equal(Number(await field('markerX').inputValue()),6);
  await button('Pase').click();
  await court.click({position:{x:bounds.width*.4,y:bounds.height*.4}});
  await court.click({position:{x:bounds.width*.55,y:bounds.height*.6}});
  assert.equal(await court.locator('path[stroke-dasharray]').count(),1);
  await field('condition').fill('Cambio');await button('Clonar como siguiente paso').click();
  assert.equal(await field('frames').locator('option').count(),2);
  await field('frames').selectOption({index:0});
  await field('condition').fill('Drop');await button('Clonar como siguiente paso').click();
  assert.equal(await field('frames').locator('option').count(),3);
  await field('frames').selectOption({index:0});await button('Reproducir').click();
  assert.match(await field('status').innerText(),/Elige una alternativa/);
  await field('bookTitle').fill('Playbook prueba');await button('Crear playbook').click();
  await button('Añadir jugada actual').click();
  assert.match(await field('bookEntries').innerText(),/Prueba entrenador/);
  const download=page.waitForEvent('download');await button('Exportar JSON').click();
  const file=await (await download).path();const data=JSON.parse(await readFile(file,'utf8'));
  assert.equal(data.plays.length,2);assert.equal(data.playbooks.length,1);
  assert.deepEqual(data.plays[1].edges.map(e=>e.condition),['Cambio','Drop']);
  await field('file').setInputFiles(file);
  await page.waitForFunction(()=>document.querySelector('[data-field=status]').textContent.includes('Biblioteca importada'));
  const clip={schema:'iqbasket.vision.tactics-clip',version:1,clip:{reviewStatus:'approved',coordinateSystem:'fiba-metres-v1',clipId:'fixture',title:'Reviewed trace',court:'half',startMs:1000,endMs:2000,frames:[{durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:3,y:7}]},{durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:4,y:3}]}]}};
  await field('file').setInputFiles({name:'vision.tactics.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(clip))});
  await page.getByText('Evidencia Vision revisada localmente',{exact:false}).waitFor();assert.equal(await field('title').inputValue(),'Reviewed trace');
  assert.match(await field('geometry').innerText(),/Posiciones revisadas/);
  const svgDownload=page.waitForEvent('download');await button('Exportar imagen SVG').click();
  assert.match((await svgDownload).suggestedFilename(),/\.svg$/);
  for(const width of [390,768,1366]) {
   await page.setViewportSize({width,height:844});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true,'overflow '+width);
  }
  assert.deepEqual(errors,[]);
  console.log(engine.name(),': animation, marker, strokes, branches, playbook, exchange, responsive OK');
 } finally{await browser.close();}
}
