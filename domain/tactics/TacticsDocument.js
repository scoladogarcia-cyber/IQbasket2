/**
 * IQBasket Tactics: provider-independent, versioned exchange model.
 * All coordinates are metres from the near baseline and left sideline.
 * No athletes, auth, personal data or proprietary board format are required.
 */
export const SCHEMA = 'iqbasket.tactics.workspace';
export const VERSION = 1;
export const COURTS = Object.freeze({ half: { width: 15, length: 14 }, full: { width: 15, length: 28 } });
export const PLAY_TYPES = Object.freeze(['attack', 'defense', 'drill', 'special', 'scouting']);
export const ENTITY_TYPES = Object.freeze(['attacker', 'defender', 'ball', 'cone']);
export const MARK_TYPES = Object.freeze(['move', 'pass', 'screen', 'dribble']);
const LIMITS = Object.freeze({ plays: 100, frames: 80, entities: 24, marks: 80, edges: 240, playbooks: 50, text: 1200, bytes: 4_000_000 });
const fail = msg => { throw new Error('TACTICS_INVALID: ' + msg); };
const object = (v, name) => v && typeof v === 'object' && !Array.isArray(v) ? v : fail(name);
const list = (v, max, name) => Array.isArray(v) && v.length <= max ? v : fail(name);
const str = (v, max, name, empty = false) => typeof v === 'string' && v.length <= max && (empty || v.trim()) ? v.trim() : fail(name);
const id = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v) ? v : fail('id');
const enumValue = (v, values, name) => values.includes(v) ? v : fail(name);
const num = (v, min, max, name) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : fail(name);
const unique = (values, name) => { if(new Set(values).size !== values.length) fail(name); };
const point = (p, court) => { object(p,'point'); return {x:num(p.x,0,court.width,'x'),y:num(p.y,0,court.length,'y')}; };
export function newId() { return globalThis.crypto.randomUUID(); }
export function emptyWorkspace() { return {schema:SCHEMA,version:VERSION,plays:[],playbooks:[]}; }
export function createPlay(title, court='half', type='attack') {
  const length = COURTS[court]?.length ?? fail('court');
  const locations = [[7.5,Math.min(11.5,length-1)],[2.5,9],[12.5,9],[3.3,4.7],[11.7,4.7]];
  const entities = locations.map(([x,y],i)=>({id:newId(),type:'attacker',label:String(i+1),x,y}));
  entities.push({id:newId(),type:'ball',label:'',x:7.9,y:11.5});
  const first = {id:newId(),title:'1',durationMs:1200,entities,marks:[]};
  return normalizePlay({id:newId(),title,court,type,notes:'',frames:[first],edges:[]});
}
function normalizeEntity(raw,court) {
  const e=object(raw,'entity');
  return {id:id(e.id),type:enumValue(e.type,ENTITY_TYPES,'entity type'),label:str(e.label??'',12,'label',true),...point(e,court)};
}
function normalizeMark(raw,court) {
  const m=object(raw,'mark');
  return {id:id(m.id),type:enumValue(m.type,MARK_TYPES,'mark type'),from:point(m.from,court),to:point(m.to,court)};
}
function normalizeFrame(raw,court) {
  const f=object(raw,'frame');
  const entities=list(f.entities,LIMITS.entities,'entities').map(e=>normalizeEntity(e,court));
  const marks=list(f.marks,LIMITS.marks,'marks').map(m=>normalizeMark(m,court));
  unique(entities.map(e=>e.id),'duplicate entity'); unique(marks.map(m=>m.id),'duplicate mark');
  if(entities.filter(e=>e.type==='ball').length>1) fail('one ball per frame');
  return {id:id(f.id),title:str(f.title,100,'frame title'),durationMs:num(f.durationMs,100,15000,'duration'),entities,marks};
}
export function normalizePlay(raw) {
  const p=object(raw,'play'), court=enumValue(p.court,Object.keys(COURTS),'court');
  const frames=list(p.frames,LIMITS.frames,'frames').map(f=>normalizeFrame(f,COURTS[court]));
  if(!frames.length) fail('empty frames'); unique(frames.map(f=>f.id),'duplicate frame');
  const positions=new Map(frames.map((f,i)=>[f.id,i]));
  const edges=list(p.edges,LIMITS.edges,'edges').map(raw=>{
    const e=object(raw,'edge'), from=id(e.from),to=id(e.to);
    // Forward-only graph always terminates. Branches may skip frames.
    if(!positions.has(from)||!positions.has(to)||positions.get(from)>=positions.get(to)) fail('edge order');
    return {id:id(e.id),from,to,condition:str(e.condition,160,'condition')};
  });
  unique(edges.map(e=>e.id),'duplicate edge');
  unique(edges.map(e=>e.from+'|'+e.condition.toLocaleLowerCase()),'duplicate decision');
  const result={id:id(p.id),title:str(p.title,100,'title'),type:enumValue(p.type,PLAY_TYPES,'play type'),court,notes:str(p.notes??'',LIMITS.text,'notes',true),frames,edges};
  // Optional opaque source reference: never stores a raw video or player identity.
  if(p.source!==undefined) {
    const s=object(p.source,'source');
    const startMs=num(s.startMs,0,86_400_000,'startMs');
    result.source={kind:enumValue(s.kind,['vision'],'source kind'),clipId:id(s.clipId),startMs,endMs:num(s.endMs,startMs,86_400_000,'endMs')};
    if(result.source.endMs<=startMs)fail('empty source interval');
  }
  return result;
}
export function normalizeWorkspace(raw) {
  const w=object(raw,'workspace');
  if(w.schema!==SCHEMA||w.version!==VERSION) fail('unsupported schema/version');
  const plays=list(w.plays,LIMITS.plays,'plays').map(normalizePlay);
  unique(plays.map(p=>p.id),'duplicate play');
  const ids=new Set(plays.map(p=>p.id));
  const playbooks=list(w.playbooks,LIMITS.playbooks,'playbooks').map(raw=>{
    const b=object(raw,'playbook'), playIds=list(b.playIds,LIMITS.plays,'playbook entries').map(id);
    unique(playIds,'duplicate playbook entry');
    if(playIds.some(x=>!ids.has(x))) fail('unknown playbook play');
    return {id:id(b.id),title:str(b.title,100,'playbook title'),playIds};
  });
  unique(playbooks.map(b=>b.id),'duplicate playbook');
  return {schema:SCHEMA,version:VERSION,plays,playbooks};
}
export function parseWorkspace(text) {
  if(typeof text!=='string'||new TextEncoder().encode(text).length>LIMITS.bytes) fail('file size');
  return normalizeWorkspace(JSON.parse(text));
}
export function serializeWorkspace(workspace) {
  const text=JSON.stringify(normalizeWorkspace(workspace),null,2);
  if(new TextEncoder().encode(text).length>LIMITS.bytes) fail('file size');
  return text;
}
export function cloneFrame(play,frameId,condition='Continue') {
  const next=normalizePlay(play),original=next.frames.find(f=>f.id===frameId);
  if(!original) fail('unknown frame');
  const frame={...structuredClone(original),id:newId(),title:String(next.frames.length+1),marks:[]};
  next.frames.push(frame);
  next.edges.push({id:newId(),from:frameId,to:frame.id,condition});
  return {play:normalizePlay(next),frameId:frame.id};
}
export function addDecision(play,from,to,condition) {
  const next=normalizePlay(play);
  next.edges.push({id:newId(),from,to,condition});
  return normalizePlay(next);
}
export function removeFrame(play,frameId) {
  const next=normalizePlay(play);
  if(!next.frames.some(f=>f.id===frameId)) fail('unknown frame');
  next.frames=next.frames.filter(f=>f.id!==frameId);
  next.edges=next.edges.filter(e=>e.from!==frameId&&e.to!==frameId);
  return normalizePlay(next);
}
/** Linear animation, only between same semantic markers (stable ids). */
export function interpolateFrame(from,to,progress) {
  const t=Math.max(0,Math.min(1,progress));
  const target=new Map(to.entities.map(e=>[e.id,e]));
  if(t===1)return structuredClone(to);
  return {...from,entities:from.entities.map(e=>{
    const n=target.get(e.id);
    return n&&n.type===e.type?{...e,x:e.x+(n.x-e.x)*t,y:e.y+(n.y-e.y)*t}:{...e};
  })};
}
