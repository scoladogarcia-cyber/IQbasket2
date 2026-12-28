/**
 * Isolated tactic editor. The host supplies the container; persistence is
 * explicit file exchange only. Never consumes account or team/player data.
 * destroy() cancels animations and releases event handlers.
 */
import {addDecision,cloneFrame,createPlay,emptyWorkspace,interpolateFrame,newId,normalizeWorkspace,parseWorkspace,removeFrame,serializeWorkspace,COURTS} from '../../domain/tactics/TacticsDocument.js';
import {describeTacticalFrame} from '../../domain/tactics/TacticalGeometry.js';
import {importTacticsFile} from '../../domain/tactics/TacticsImport.js';
import {getCourtPoint,renderCourt} from './TacticsCourt.js';

const TYPES={attack:'Ataque',defense:'Defensa',drill:'Ejercicio',special:'Situación especial',scouting:'Scouting'};
const TOOLS={select:'Mover',attacker:'Atacante',defender:'Defensor',ball:'Balón',cone:'Cono',move:'Movimiento',pass:'Pase',screen:'Bloqueo',dribble:'Bote'};
const MARKS=new Set(['move','pass','screen','dribble']);
const addNode=(p,name,text,value)=>{const n=document.createElement(name);if(text!==undefined)n.textContent=text;if(value!==undefined)n.value=value;p.append(n);return n;};
const download=(file,mime,data)=>{
  const url=URL.createObjectURL(new Blob([data],{type:mime}));const a=document.createElement('a');
  a.href=url;a.download=file;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
export function mountTacticsStudio(host,{initialWorkspace=emptyWorkspace(),access=null,labels=null,authorize=async()=>{},onDirty=()=>{}}={}) {
  const permitted=action=>!access||access[action]===true;
  const requireAction=action=>{if(!permitted(action))throw Error("TACTICS_ACCESS_DENIED");};
  const modified=(isImport=false)=>{dirty=true;onDirty({isImport});};
  let workspace=normalizeWorkspace(initialWorkspace),playId=workspace.plays[0]?.id,frameId=workspace.plays[0]?.frames[0]?.id;
  let tool='select',selected=null,firstPoint=null,drag=null,bookId=null,animation=null,dirty=false;
  const abort=new AbortController(),on=(n,e,h)=>n.addEventListener(e,h,{signal:abort.signal});
  host.classList.add('iqt-studio');
  host.innerHTML=`
    <header class="iqt-header"><div><p class="iqt-brand">IQBasket Tactics</p><h1>Estudio táctico</h1><p data-field="description">Diseña, anima y organiza jugadas. Espacio local de demostración: no conectado a equipos ni cuentas.</p></div>
      <div class="iqt-actions"><button data-cmd="import">Importar JSON</button><button data-cmd="export">Exportar JSON</button><input data-field="file" type="file" accept=".json,application/json" hidden></div></header>
    <p data-field="status" role="status" aria-live="polite" class="iqt-status">Los cambios se conservan en esta sesión; exporta tu trabajo antes de salir.</p>
    <div class="iqt-grid">
      <aside class="iqt-panel">
        <h2>Biblioteca</h2><label>Nombre de jugada<input data-field="newTitle" maxlength="100" placeholder="Ej. Salida de presión"></label>
        <label>Tipo<select data-field="newType"></select></label>
        <label>Cancha<select data-field="newCourt"><option value="half">Media pista</option><option value="full">Pista completa</option></select></label>
        <button data-cmd="create" class="iqt-primary">Nueva jugada</button>
        <label>Jugadas<select data-field="plays" size="5" aria-label="Jugadas"></select></label>
        <button data-cmd="removePlay">Eliminar jugada</button>
        <h2>Playbooks</h2><label>Nombre del playbook<input data-field="bookTitle" maxlength="100" placeholder="Ej. Ataque de media pista"></label>
        <button data-cmd="newBook">Crear playbook</button>
        <label>Playbook activo<select data-field="books"></select></label>
        <button data-cmd="addBookPlay">Añadir jugada actual</button>
        <ol data-field="bookEntries"></ol>
      </aside>
      <main class="iqt-panel iqt-main">
        <div class="iqt-playhead"><label>Nombre de jugada<input data-field="title" maxlength="100"></label><label>Tipo<select data-field="type"></select></label></div>
        <div data-field="tools" class="iqt-toolbar" role="group" aria-label="Herramientas de pizarra"></div>
        <div class="iqt-court-wrap"><svg data-field="court" tabindex="0" role="img" aria-label="Pizarra de baloncesto"></svg></div>
        <p data-field="help" class="iqt-help"></p>
        <div class="iqt-actions"><button data-cmd="removeMarker">Quitar marcador</button><button data-cmd="clearMarks">Quitar trazos</button><button data-cmd="svg">Exportar imagen SVG</button></div>
        <div class="iqt-positions"><label>Marcador<select data-field="marker"></select></label><label>Etiqueta<input data-field="markerLabel" maxlength="12"></label><label>X (m)<input data-field="markerX" type="number" step=".1" min="0"></label><label>Y (m)<input data-field="markerY" type="number" step=".1" min="0"></label></div>
        <div class="iqt-frames"><label>Fotograma<select data-field="frames"></select></label><label>Nombre<input data-field="frameTitle" maxlength="100"></label><label>Duración (ms)<input data-field="duration" type="number" min="100" max="15000" step="100"></label></div>
        <div class="iqt-actions"><button data-cmd="newFrame" class="iqt-primary">Clonar como siguiente paso</button><button data-cmd="play">Reproducir</button><button data-cmd="stop">Detener</button><button data-cmd="removeFrame">Eliminar paso</button></div>
      </main>
      <aside class="iqt-panel"><h2>Árbol de decisión</h2><p>Enlaza un paso con una respuesta táctica posterior. La reproducción se detiene si hay varias alternativas.</p>
        <label>Desde<select data-field="from"></select></label><label>Hasta<select data-field="to"></select></label><label>Condición<input data-field="condition" maxlength="160" placeholder="Ej. El defensor cambia"></label>
        <button data-cmd="addEdge">Añadir alternativa</button><div data-field="tree" class="iqt-tree"></div>
        <h2 data-field="geometryTitle">Lectura de espacios</h2><div data-field="geometry" aria-live="polite"></div><h2>Consignas de la jugada</h2><label>Objetivos y detalles<textarea data-field="notes" rows="6" maxlength="1200"></textarea></label>
      </aside>
    </div>`;
  const f=n=>host.querySelector('[data-field="'+n+'"]'),cmd=n=>host.querySelector('[data-cmd="'+n+'"]');
  if(labels){host.querySelector("h1").textContent=labels.title;f("description").textContent=labels.desc;f("status").textContent=labels.saved;}
  const current=()=>workspace.plays.find(p=>p.id===playId);
  const frame=()=>current()?.frames.find(x=>x.id===frameId);
  const book=()=>workspace.playbooks.find(b=>b.id===bookId);
  const currentMarker=()=>frame()?.entities.find(e=>e.id===selected);
  const status=msg=>{f('status').textContent=msg;};
  const fail=error=>status(error.message||String(error));
  const stop=()=>{if(animation!==null)cancelAnimationFrame(animation);animation=null;};
  function selectPlay(p){stop();playId=p?.id;frameId=p?.frames[0]?.id;selected=null;firstPoint=null;refresh();}
  function selectFrame(value){stop();frameId=value;selected=null;firstPoint=null;refresh();}
  function change(mutator,{refreshAll=true,action="edit"}={}){
    requireAction(action);
    stop();
    const snapshot=structuredClone(workspace);
    try { mutator(); workspace=normalizeWorkspace(workspace);modified();if(refreshAll)refresh(); }
    catch(e){ workspace=snapshot;refresh();throw e; }
  }
  function options(el,items,value){el.replaceChildren();for(const [v,label] of items)addNode(el,'option',label,v);if(value!==undefined)el.value=value;}
  function court(){const p=current(),fr=frame();if(p&&fr)renderCourt(f('court'),p.court,fr,selected);else f('court').replaceChildren();}
  function markerFields(){const e=currentMarker();options(f('marker'),[['','Seleccionar'],...(frame()?.entities||[]).map(x=>[x.id,TOOLS[x.type]+(x.label?' '+x.label:'')])],selected??'');
    for(const n of ['markerLabel','markerX','markerY'])f(n).disabled=!e||!permitted('edit');
    if(e){f('markerLabel').value=e.label;f('markerX').value=e.x.toFixed(2);f('markerY').value=e.y.toFixed(2);}else for(const n of ['markerLabel','markerX','markerY'])f(n).value='';
    cmd('removeMarker').disabled=!e||!permitted('edit'); }
  function refresh(){
    const p=current(),fr=frame();
    options(f('plays'),workspace.plays.map(x=>[x.id,x.title]),playId);
    options(f('books'),[['','Seleccionar'],...workspace.playbooks.map(b=>[b.id,b.title])],bookId??'');
    const b=book();f('bookEntries').replaceChildren();
    b?.playIds.forEach((pid,index)=>{const li=addNode(f('bookEntries'),'li');addNode(li,'span',workspace.plays.find(x=>x.id===pid).title);
      for(const [label,action] of [['↑',()=>{if(index>0){const arr=book().playIds;[arr[index-1],arr[index]]=[arr[index],arr[index-1]];}}],['↓',()=>{const arr=book().playIds;if(index<arr.length-1)[arr[index+1],arr[index]]=[arr[index],arr[index+1]];}],['Quitar',()=>{book().playIds.splice(index,1);}]]){
        const bt=addNode(li,'button',label);bt.setAttribute('aria-label',label==='↑'?'Subir jugada':label==='↓'?'Bajar jugada':'Quitar del playbook');bt.onclick=()=>safely(()=>{requireAction("playbook");change(action);});}
    });
    cmd('addBookPlay').disabled=!p||!b||b.playIds.includes(playId);cmd('newBook').disabled=false;
    for(const n of ['title','type','notes','frames','frameTitle','duration','from','to','condition','marker'])f(n).disabled=!p;
    for(const n of ['removePlay','svg','newFrame','play','stop','clearMarks','addEdge'])cmd(n).disabled=!p;
    cmd('removeFrame').disabled=!p||p.frames.length<=1;
    f('title').value=p?.title??'';f('type').value=p?.type??'attack';f('notes').value=p?.notes??'';
    const frames=(p?.frames||[]).map(x=>[x.id,x.title]);
    options(f('frames'),frames,frameId);options(f('from'),frames,frameId);
    options(f('to'),frames.filter(([id])=>p.frames.findIndex(x=>x.id===id)>p.frames.findIndex(x=>x.id===frameId)));
    f('frameTitle').value=fr?.title??'';f('duration').value=fr?.durationMs??'';
    for(const btn of f('tools').querySelectorAll('button')){btn.disabled=!p;btn.setAttribute('aria-pressed',String(btn.dataset.tool===tool));}
    markerFields();court();
    f('tree').replaceChildren();
    p?.frames.forEach(x=>{
      const section=addNode(f('tree'),'div');section.className='iqt-branch';
      const source=addNode(section,'button',x.title);source.onclick=()=>selectFrame(x.id);
      for(const edge of p.edges.filter(e=>e.from===x.id)){
        const row=addNode(section,'div'); row.className='iqt-edge';
        const dest=addNode(row,'button',edge.condition+' → '+p.frames.find(z=>z.id===edge.to).title);dest.onclick=()=>selectFrame(edge.to);
        const del=addNode(row,'button','×');del.setAttribute('aria-label','Eliminar alternativa');del.onclick=()=>safely(()=>change(()=>{current().edges=current().edges.filter(e=>e.id!==edge.id);}));
      }
    });
    if(access){
      cmd('create').disabled=!permitted('create');cmd('removePlay').disabled=!p||!permitted('archive')||(workspace.playbooks.some(b=>b.playIds.includes(playId))&&!permitted('playbook'));
      cmd('import').disabled=!permitted('import');cmd('export').disabled=!permitted('export');cmd('svg').disabled=!p||!permitted('export');
      for(const n of ['newBook','addBookPlay'])cmd(n).disabled=cmd(n).disabled||!permitted('playbook')||!permitted('edit');
      for(const el of f('bookEntries').querySelectorAll('button'))el.disabled=!permitted('playbook')||!permitted('edit');
      for(const n of ['title','type','notes','frameTitle','duration','condition','markerLabel','markerX','markerY'])f(n).disabled=f(n).disabled||!permitted('edit');
      for(const n of ['removeFrame','clearMarks','newFrame','addEdge','removeMarker'])cmd(n).disabled=cmd(n).disabled||!permitted('edit');
      for(const el of f('tree').querySelectorAll('button[aria-label="Eliminar alternativa"]'))el.disabled=!permitted('edit');
      for(const el of f('tools').querySelectorAll('button'))el.disabled=!permitted('edit');
    }
    f('status').dataset.source=p?.source?'vision':'manual';
    const source=host.querySelector('[data-source-note]');if(source)source.remove();
    if(p?.source){const note=document.createElement('p');note.dataset.sourceNote='';note.textContent=(labels?.source||'Evidencia Vision revisada localmente')+' · '+p.source.startMs/1000+' – '+p.source.endMs/1000+' s';f('help').after(note);}
    const g=f('geometry');g.replaceChildren();
    if(p&&fr){
      const metric=describeTacticalFrame(p,fr.id),num=v=>v===null?'N/D':v.toFixed(2)+' m';
      addNode(g,'p',metric.kind==='reviewed-trace'?'Posiciones revisadas; medidas descriptivas.':'Geometría diseñada; no es rendimiento observado.');
      addNode(g,'p','Anchura ofensiva: '+num(metric.attackingWidthM)+' · Profundidad: '+num(metric.attackingDepthM));
      addNode(g,'p','Atacantes: '+metric.attackers+' · Defensores: '+metric.defenders+' · Alternativas: '+metric.branches);
      const distances=metric.nearestDefenderM.filter(x=>x.metres!==null);
      if(distances.length)addNode(g,'p','Defensor más próximo: '+distances.map(x=>x.label+': '+num(x.metres)).join(' · '));
    }
    f('help').textContent=!p?'Crea una jugada para empezar.':MARKS.has(tool)?(firstPoint?'Marca el destino.':'Marca origen y destino en la pista.'):'Selecciona o arrastra marcadores. También puedes editar coordenadas y etiquetas abajo.';
  }
  function safely(fn){try{fn();}catch(e){fail(e);}}
  function click(n,fn){on(cmd(n),'click',()=>safely(fn));}
  function field(n,fn){on(f(n),'change',()=>safely(fn));}
  for(const [v,l] of Object.entries(TYPES)){addNode(f('newType'),'option',l,v);addNode(f('type'),'option',l,v);}
  for(const [v,l] of Object.entries(TOOLS)){const bt=addNode(f('tools'),'button',l);bt.dataset.tool=v;bt.setAttribute('aria-pressed','false');on(bt,'click',()=>{stop();tool=v;firstPoint=null;refresh();});}
  click('create',()=>{const p=createPlay(f('newTitle').value,f('newCourt').value,f('newType').value);change(()=>workspace.plays.push(p),{action:"create"});selectPlay(p);f('newTitle').value='';status('Jugada creada.');});
  click('removePlay',()=>{if(!current()||!confirm('¿Eliminar esta jugada de la biblioteca y de sus playbooks?'))return;
    if(workspace.playbooks.some(b=>b.playIds.includes(playId)))requireAction('playbook');change(()=>{workspace.plays=workspace.plays.filter(p=>p.id!==playId);for(const b of workspace.playbooks)b.playIds=b.playIds.filter(id=>id!==playId);},{action:'archive'});selectPlay(workspace.plays[0]);});
  field('plays',()=>selectPlay(workspace.plays.find(p=>p.id===f('plays').value)));
  field('title',()=>change(()=>{current().title=f('title').value;}));
  field('type',()=>change(()=>{current().type=f('type').value;}));
  field('notes',()=>change(()=>{current().notes=f('notes').value;}));
  field('frames',()=>selectFrame(f('frames').value));
  field('frameTitle',()=>change(()=>{frame().title=f('frameTitle').value;}));
  field('duration',()=>change(()=>{frame().durationMs=Number(f('duration').value);}));
  field('from',()=>{const p=current(),idx=p.frames.findIndex(x=>x.id===f('from').value);options(f('to'),p.frames.slice(idx+1).map(x=>[x.id,x.title]));});
  click('newFrame',()=>{const p=current(),n=p.edges.filter(e=>e.from===frameId).length;const condition=f('condition').value.trim()||(n?'Alternativa '+(n+1):'Continuación');const result=cloneFrame(p,frameId,condition);f('condition').value='';change(()=>workspace.plays[workspace.plays.findIndex(x=>x.id===p.id)]=result.play);selectFrame(result.frameId);});
  click('removeFrame',()=>{const p=current();const result=removeFrame(p,frameId);change(()=>workspace.plays[workspace.plays.findIndex(x=>x.id===p.id)]=result);selectFrame(result.frames[0].id);});
  click('addEdge',()=>{const p=current(),result=addDecision(p,f('from').value,f('to').value,f('condition').value);change(()=>workspace.plays[workspace.plays.findIndex(x=>x.id===p.id)]=result);f('condition').value='';});
  field('marker',()=>{selected=f('marker').value||null;markerFields();court();});
  for(const name of ['markerLabel','markerX','markerY'])field(name,()=>change(()=>{const e=currentMarker();e.label=f('markerLabel').value;e.x=Number(f('markerX').value);e.y=Number(f('markerY').value);}));
  click('removeMarker',()=>{change(()=>{frame().entities=frame().entities.filter(x=>x.id!==selected);});selected=null;refresh();});
  click('clearMarks',()=>change(()=>{frame().marks=[];}));
  click('newBook',()=>{const b={id:newId(),title:f('bookTitle').value,playIds:[]};requireAction('playbook');change(()=>workspace.playbooks.push(b));bookId=b.id;f('bookTitle').value='';refresh();});
  field('books',()=>{bookId=f('books').value||null;refresh();});
  click('addBookPlay',()=>{requireAction('playbook');change(()=>book().playIds.push(playId));});
  const svg=f('court');
  on(svg,'pointerdown',e=>safely(()=>{
    if(!current()||!frame()||e.button!==0||!permitted('edit'))return;stop();
    const point=getCourtPoint(svg,e,current().court);
    if(tool==='select'){
      selected=e.target.closest('[data-marker-id]')?.getAttribute('data-marker-id')??null;
      if(selected){drag={id:selected,pointer:e.pointerId,original:{...currentMarker()}};svg.setPointerCapture(e.pointerId);}
      markerFields();court();
    }else if(MARKS.has(tool)){
      if(!firstPoint){firstPoint=point;refresh();}else{const from=firstPoint;firstPoint=null;change(()=>frame().marks.push({id:newId(),type:tool,from,to:point}));}
    }else{const type=tool;const fr=frame();const label=type==='attacker'||type==='defender'?String(fr.entities.filter(x=>x.type===type).length+1):'';
      change(()=>{if(type==='ball')fr.entities=fr.entities.filter(x=>x.type!=='ball');fr.entities.push({id:newId(),type,label,...point});});}
  }));
  on(svg,'pointermove',e=>{if(!drag||drag.pointer!==e.pointerId)return;const m=currentMarker();if(!m)return;Object.assign(m,getCourtPoint(svg,e,current().court));court();markerFields();});
  on(svg,'pointerup',e=>{if(!drag||drag.pointer!==e.pointerId)return;drag=null;workspace=normalizeWorkspace(workspace);modified();refresh();});
  on(svg,'pointercancel',e=>{if(!drag||drag.pointer!==e.pointerId)return;if(currentMarker())Object.assign(currentMarker(),drag.original);drag=null;refresh();});
  on(svg,'keydown',e=>{if(!permitted('edit')||!currentMarker()||!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();safely(()=>change(()=>{const m=currentMarker(),c=COURTS[current().court];m.x=Math.max(0,Math.min(c.width,m.x+(e.key==='ArrowRight'?.2:e.key==='ArrowLeft'?-.2:0)));m.y=Math.max(0,Math.min(c.length,m.y+(e.key==='ArrowDown'?.2:e.key==='ArrowUp'?-.2:0)));}));});
  function animateFrom(id){
    const p=current(),from=p.frames.find(x=>x.id===id);const next=p.edges.filter(e=>e.from===id);
    if(next.length!==1){animation=null;status(next.length?'Elige una alternativa en el árbol de decisión.':'Fin de la secuencia.');refresh();return;}
    const to=p.frames.find(x=>x.id===next[0].to);let start;
    const animate=now=>{start??=now;const t=Math.min(1,(now-start)/from.durationMs);renderCourt(svg,p.court,interpolateFrame(from,to,t));if(t<1)animation=requestAnimationFrame(animate);else{frameId=to.id;animateFrom(to.id);}};
    animation=requestAnimationFrame(animate);
  }
  click('play',()=>{selected=null;stop();animateFrom(frameId);});click('stop',()=>{stop();refresh();});
  click('import',()=>{requireAction('import');f('file').click();});
  on(f('file'),'change',async()=>{const file=f('file').files[0];if(!file)return;try{
    requireAction('import');await authorize('import');if(abort.signal.aborted)return;
    if(file.size>4_000_000)throw Error('Archivo demasiado grande');const raw=await file.text();if(abort.signal.aborted)return;
    if(access){const result=importTacticsFile(raw,workspace,{canReview:permitted('review')});if(result.kind==='vision')await authorize('review');
      if(abort.signal.aborted)return;workspace=result.workspace;modified(true);bookId=null;selectPlay(workspace.plays.at(-1));status('Biblioteca importada sin sobrescribir.');
    }else{const result=importTacticsFile(raw,workspace,{canReview:true});workspace=result.workspace;bookId=null;modified();selectPlay(workspace.plays.at(-1));status('Biblioteca importada sin sobrescribir.');}
    }catch(e){if(!abort.signal.aborted)fail(e);}finally{if(!abort.signal.aborted)f('file').value='';}});
  on(cmd('export'),'click',async()=>{try{requireAction('export');await authorize('export');if(abort.signal.aborted)return;download('iqbasket-tactics.json','application/json',serializeWorkspace(workspace));status('Descarga solicitada. Comprueba que has guardado el archivo antes de cerrar.');}catch(e){if(!abort.signal.aborted)fail(e);}});
  on(cmd('svg'),'click',async()=>{try{requireAction('export');await authorize('export');if(abort.signal.aborted)return;court();download('iqbasket-pizarra.svg','image/svg+xml',new XMLSerializer().serializeToString(svg));}catch(e){if(!abort.signal.aborted)fail(e);}});
  on(window,'beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue='';}});
  refresh();
  return {getWorkspace:()=>normalizeWorkspace(workspace),markSaved(){dirty=false;},destroy(){stop();abort.abort();host.replaceChildren();host.classList.remove('iqt-studio');}};
}
