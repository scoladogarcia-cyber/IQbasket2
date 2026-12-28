import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace,createPlay,cloneFrame,normalizeWorkspace,parseWorkspace,serializeWorkspace,addDecision,removeFrame,interpolateFrame,newId} from '../domain/tactics/TacticsDocument.js';
import {fromReviewedVisionClip} from '../domain/tactics/VisionTacticsAdapter.js';
const fresh=()=>{const w=emptyWorkspace();w.plays.push(createPlay('Pick and roll'));return w;};
test('library and playbook round trip with distinct frame ids',()=>{
  const w=fresh(),p=w.plays[0];w.plays[0]=cloneFrame(p,p.frames[0].id).play;
  w.playbooks.push({id:newId(),title:'Playbook',playIds:[p.id]});
  assert.deepEqual(parseWorkspace(serializeWorkspace(w)),w);
  assert.notEqual(w.plays[0].frames[0].id,w.plays[0].frames[1].id);
  assert.equal(w.plays[0].frames[0].entities[0].id,w.plays[0].frames[1].entities[0].id);
});
test('rejects unknown workspace versions, oversized import and dangling references',()=>{
  const w=fresh();assert.throws(()=>normalizeWorkspace({...w,version:2}));assert.throws(()=>parseWorkspace(' '.repeat(4000001)));
  w.playbooks.push({id:'b',title:'Book',playIds:['unknown']});assert.throws(()=>normalizeWorkspace(w));
});
test('rejects duplicate ids, unsafe numbers and unbounded coordinates',()=>{
  const w=fresh();w.plays[0].frames[0].entities[0].x=16;assert.throws(()=>normalizeWorkspace(w));
  w.plays[0].frames[0].entities[0].x=NaN;assert.throws(()=>normalizeWorkspace(w));
  const q=fresh();q.plays.push(q.plays[0]);assert.throws(()=>normalizeWorkspace(q));
});
test('decision graph rejects cycles, same-frame and ambiguous decisions',()=>{
  let p=fresh().plays[0];const a=p.frames[0].id;let result=cloneFrame(p,a,'Switch');p=result.play;const b=result.frameId;
  assert.throws(()=>addDecision(p,b,a,'Reverse'));assert.throws(()=>addDecision(p,a,a,'Self'));assert.throws(()=>addDecision(p,a,b,'switch'));
  result=cloneFrame(p,a,'Drop');p=result.play;assert.equal(p.edges.length,2);
  assert.equal(removeFrame(p,b).edges.length,1);
});
test('single frame may not be removed',()=>{const p=fresh().plays[0];assert.throws(()=>removeFrame(p,p.frames[0].id));});
test('interpolates only stable positions and returns exact terminal frame',()=>{
  const p=fresh().plays[0],a=p.frames[0],b=cloneFrame(p,a.id).play.frames[1];
  b.entities[0].x=5.5;
  assert.equal(interpolateFrame(a,b,.5).entities[0].x,6.5);assert.deepEqual(interpolateFrame(a,b,1),b);assert.equal(a.entities[0].x,7.5);
});
test('Vision adapter accepts reviewed calibrated anonymized roles, rejects unreviewed and pixel data',()=>{
  const clip={reviewStatus:'approved',coordinateSystem:'fiba-metres-v1',clipId:'clip_1',title:'Reviewed clip',court:'half',startMs:100,endMs:2000,
    frames:[{durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:7,y:8,playerName:'should be removed'}]},
      {durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:10,y:11}]}]};
  const p=fromReviewedVisionClip(clip);assert.equal(p.frames[0].entities[0].id,'off_1');assert.equal(p.source.clipId,'clip_1');
  assert.equal('playerName' in p.frames[0].entities[0],false);
  assert.throws(()=>fromReviewedVisionClip({...clip,reviewStatus:'pending'}));
  assert.throws(()=>fromReviewedVisionClip({...clip,coordinateSystem:'pixels'}));
});
test('unknown input properties are discarded, not applied as executable fields',()=>{
  const w=fresh();w.plays[0].html='<script>alert(1)</script>';const clean=normalizeWorkspace(w);assert.equal('html' in clean.plays[0],false);
});
