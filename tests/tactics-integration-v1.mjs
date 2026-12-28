import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyWorkspace,createPlay} from '../domain/tactics/TacticsDocument.js';
import {importTacticsFile,mergeTacticsWorkspace} from '../domain/tactics/TacticsImport.js';
import {TacticsRepository} from '../services/tactics/TacticsRepository.js';
import {strictRouteAllowedV95} from '../domain/commercial/StrictRouteScopeV95.js';
import {Permission,ROLE_PERMISSIONS} from '../security/permissions.js';
const scope={teamId:'00000000-0000-4000-8000-000000000001',teamSeasonId:'00000000-0000-4000-8000-000000000002'};
const clip={schema:'iqbasket.vision.tactics-clip',version:1,clip:{reviewStatus:'approved',coordinateSystem:'fiba-metres-v1',clipId:'opaque',title:'Reviewed cut',court:'half',startMs:1500,endMs:2500,frames:[{durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:3,y:7}]},{durationMs:1000,entities:[{roleId:'off_1',type:'attacker',label:'1',x:4,y:3}]}]}};
test('import is additive, repeat-safe and rejects conflicting IDs',()=>{
 const w=emptyWorkspace();w.plays.push(createPlay('existing'));const x=emptyWorkspace();x.plays.push(createPlay('new'));
 const merged=mergeTacticsWorkspace(w,x);assert.equal(merged.plays.length,2);
 assert.deepEqual(mergeTacticsWorkspace(merged,x),merged);x.plays[0].title='conflict';assert.throws(()=>mergeTacticsWorkspace(merged,x),/CONFLICT/);
});
test('reviewed Vision clip has stable provenance and cannot duplicate or bypass review',()=>{
 const w=emptyWorkspace();assert.throws(()=>importTacticsFile(JSON.stringify(clip),w),/REVIEW/);
 const first=importTacticsFile(JSON.stringify(clip),w,{canReview:true});
 assert.equal(first.kind,'vision');assert.equal(first.workspace.plays[0].source.clipId,'opaque');
 assert.deepEqual(importTacticsFile(JSON.stringify(clip),first.workspace,{canReview:true}).workspace,first.workspace);
 assert.throws(()=>importTacticsFile(JSON.stringify({...clip,clip:{...clip.clip,reviewStatus:'candidate'}}),w,{canReview:true}),/calibrated and reviewed/);
});
test('repository trusts only server plus authenticated/preview role, no fallback on missing RPC',async()=>{
 const auth={can:()=>true,canPreview:()=>true};let allowed=true;
 const client={rpc:async()=>allowed?{data:{view:true,create:true}}:{error:{code:'PGRST202'}}};
 const repo=new TacticsRepository(client,auth);assert.equal((await repo.access(scope)).view,true);
 auth.canPreview=()=>false;assert.equal((await repo.access(scope)).view,false);
 auth.canPreview=()=>true;allowed=false;assert.equal((await repo.access(scope)).view,false);
 assert.equal((await repo.access({teamId:scope.teamId})).view,false);
 await assert.rejects(repo.load(scope),/DENIED/);
});
test('revision conflict keeps client data and exact scoped parameters',async()=>{
 const calls=[];const auth={can:()=>true,canPreview:()=>true};
 const repo=new TacticsRepository({rpc:async(name,args)=>{calls.push([name,args]);if(name==='iq_tactics_access_v1')return {data:{view:true,import:true}};if(name==='iq_tactics_load_v1')return {data:{revision:1,workspace:emptyWorkspace()}};return {error:{code:'40001'}};}},auth);
 assert.equal((await repo.load(scope)).revision,1);
 await assert.rejects(repo.save(scope,emptyWorkspace(),1,{imported:true}),/REVISION_CONFLICT/);
 const [,args]=calls.at(-1);assert.equal(args.p_expected_revision,1);assert.equal(args.p_team_season_id,scope.teamSeasonId);assert.equal(args.p_imported,true);
});
test('tactics denies legacy fallback and even superadmin without scoped server grant',()=>{
 assert.equal(strictRouteAllowedV95(null,'tactics'),false);
 assert.equal(strictRouteAllowedV95({status:'VERIFIED',globalSuperadmin:true},'tactics'),false);
 assert.equal(strictRouteAllowedV95({status:'UNAVAILABLE',tacticsAccess:{view:true}},'tactics'),false);
 assert.equal(strictRouteAllowedV95({status:'VERIFIED',tacticsAccess:{view:true}},'tactics'),true);
 for(const role of ['JUGADOR','FAMILIA_TUTOR','INVITADO','VISOR'])assert.equal((ROLE_PERMISSIONS[role]||[]).includes(Permission.VIEW_TACTICS),false);
});
import {describeTacticalFrame} from '../domain/tactics/TacticalGeometry.js';
test('geometry describes spatial coverage without interpreting events or assigning a score',()=>{
 const p=createPlay('Board');p.frames[0].entities=[{id:'a',type:'attacker',label:'1',x:2,y:3},{id:'b',type:'attacker',label:'2',x:7,y:8},{id:'d',type:'defender',label:'1',x:2,y:4}];
 const result=describeTacticalFrame(p,p.frames[0].id);assert.equal(result.kind,'diagram');assert.equal(result.attackingWidthM,5);assert.equal(result.attackingDepthM,5);assert.equal(result.nearestDefenderM[0].metres,1);
 p.frames[0].entities=p.frames[0].entities.slice(0,1);const sparse=describeTacticalFrame(p,p.frames[0].id);assert.equal(sparse.attackingWidthM,null);assert.equal(sparse.nearestDefenderM[0].metres,null);assert.equal('score' in sparse,false);
});
