import {chromium,webkit} from '@playwright/test';
import assert from 'node:assert/strict';
const base=process.env.TACTICS_VITE_URL||'http://127.0.0.1:4174';
for(const engine of process.env.TACTICS_CHROMIUM_PATH?[chromium]:[chromium,webkit]){
 const browser=await engine.launch({headless:true,...(process.env.TACTICS_CHROMIUM_PATH?{executablePath:process.env.TACTICS_CHROMIUM_PATH,args:['--no-sandbox','--no-proxy-server']}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.goto(base+'/tools/tactics-preview/');
  await page.evaluate(async()=>{
    const {TacticsView}=await import('/views/tactics/TacticsView.js'),{emptyWorkspace}=await import('/domain/tactics/TacticsDocument.js');
    const scope={teamId:'00000000-0000-4000-8000-000000000001',teamSeasonId:'00000000-0000-4000-8000-000000000002'};
    let revision=0,workspace=emptyWorkspace(),mode='write';
    const caps=()=>({view:true,create:mode==='write',edit:mode==='write',archive:mode==='write',import:mode==='write',export:mode==='write',review:mode==='write',playbook:mode==='write'});
    const client={rpc:async(name,args)=>{
      if(name==='iq_tactics_access_v1')return {data:caps()};
      if(name==='iq_tactics_load_v1')return {data:{revision,workspace:structuredClone(workspace)}};
      if(name==='iq_tactics_save_v1'){if(args.p_expected_revision!==revision)return {error:{code:'40001'}};revision++;workspace=structuredClone(args.p_workspace);return {data:{revision,workspace}};}
      throw Error(name);
    }};
    const auth={can:()=>true,canPreview:()=>true,getCurrentUser:()=>({id:'fictional'})};
    document.body.replaceChildren();const host=document.createElement('main');document.body.append(host);
    const view=new TacticsView(client,auth);
    window.testTactics={reload:()=>view.render(host,scope,caps()),readonly:()=>{mode='read';return view.render(host,scope,caps());},conflict:()=>revision++,deny:()=>view.render(host,scope,{view:false})};
    await window.testTactics.reload();
  });
  const button=n=>page.getByRole('button',{name:n,exact:true});
  await page.locator('[data-field=newTitle]').fill('Saved library');
  await button('Nueva jugada').click();await button('Guardar biblioteca').click();
  await page.getByText('Guardado · Revisión 1').waitFor();
  await page.evaluate(()=>window.testTactics.reload());assert.equal(await page.locator('[data-field=title]').inputValue(),'Saved library');
  await page.locator('[data-field=title]').fill('Unsaved edit');await page.locator('[data-field=title]').press('Tab');
  await page.evaluate(()=>window.testTactics.conflict());await button('Guardar biblioteca').click();await page.getByText(/Otra sesión ha guardado cambios/).waitFor();
  assert.equal(await page.locator('[data-field=title]').inputValue(),'Unsaved edit');
  await page.evaluate(()=>window.testTactics.readonly());assert.equal(await page.locator('[data-field=title]').inputValue(),'Saved library');assert.equal(await button('Nueva jugada').isDisabled(),true);assert.equal(await button('Exportar JSON').isDisabled(),true);
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),true);
  await page.evaluate(()=>window.testTactics.deny());await page.getByText(/Táctica no disponible/).waitFor();assert.equal(await page.locator('[data-field=title]').count(),0);
  assert.deepEqual(errors,[]);console.log(engine.name()+': scoped host, save/reload, conflict, readonly, denied, mobile PASS (mock RPC)');
 }finally{await browser.close();}
}
