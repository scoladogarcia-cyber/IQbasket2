import assert from 'node:assert/strict';
import {compareWindows,teamDecisionModel,individualDecisionModel,activityDecisionModel,shotZoneDecisionModel} from '../domain/commercial/DecisionDashboardV101.js';
import {renderTeamDecision,renderIndividualDecision,renderActivityDecision,renderPeerDecision,renderShotDecision,renderLineupDecision} from '../views/commercial/DecisionDashboardV101View.js';
import {DECISION_V101} from '../locales/decisionDashboardV101.js';
const results=[50,60,70,65,75,85].map((value,i)=>({date:`2026-11-0${i+1}`,value,other:60,label:`Rival ${i}`,unclosed:false}));
const data={games:6,results};
const original=JSON.stringify(data),team=teamDecisionModel(data);
assert.equal(team.wins,4);assert.equal(team.losses,1);assert.equal(team.ties,1);assert.equal(team.winRate,100*4/6);
assert.deepEqual(team.trend.map(r=>[r.key,r.before,r.after,r.change]),[['value',60,75,15],['other',60,60,0],['margin',0,15,15]]);
assert.equal(JSON.stringify(data),original,'no mutation');
for(const broken of [{games:7,results},{games:6,results:results.map((r,i)=>i===1?{...r,unclosed:true}:r)},{games:6,results:results.map((r,i)=>i===1?{...r,other:null}:r)},{games:6,results:results.map((r,i)=>i===1?{...r,date:''}:r)}])assert.deepEqual(teamDecisionModel(broken).trend,[]);
assert.equal(teamDecisionModel({games:0,results:[]}).winRate,null);
assert.equal(teamDecisionModel({games:1,results:[{date:'2026-11-01',value:0,other:10}]}).scoring,0);
assert.equal(compareWindows(results.slice(1),'value'),null);
assert.equal(compareWindows([...results].reverse(),'value'),null);
assert.equal(compareWindows(results.map((r,i)=>i===3?{...r,value:null}:r),'value'),null);
const individual={games:6,selected:[{teams:['A']}],averages:{minutes:20,points:10,rebounds:2,assists:0,pir:-1},rows:results.map((r,i)=>({date:r.date,minutes:20,points:i,rebounds:2,assists:0,pir:i-5}))};
const p=individualDecisionModel(individual);assert.equal(p.metrics.find(r=>r.key==='assists').value,0);assert.equal(p.trend.find(r=>r.key==='pir').change,3);
assert.equal(individualDecisionModel({...individual,selected:[{teams:['A','B']}]}).trend.length,0);
assert.equal(individualDecisionModel({...individual,selected:[{teams:['A']},{teams:['A']}]}).trend.length,0);
assert.equal(individualDecisionModel({...individual,games:null}).trend.length,0);
assert.equal(individualDecisionModel({games:null,rows:[]}).metrics[0].value,null);
const family=activityDecisionModel('FAMILIES',{career:{attendance:0},objectives:{total:2,completed:1},recent:[{date:'2026-11-01',value:0}]});assert.equal(family.attendance,0);assert.equal(family.series[0].value,0);assert.deepEqual(family.objectives,{completed:1,total:2});
const shots={observed:5,shots:[{x:50,y:15,made:true,points:2},{x:50,y:15,made:false},{x:2,y:5,made:true},{x:95,y:5,made:false},{x:null,y:2,made:true}]};
const zones=shotZoneDecisionModel(shots);assert.equal(zones.located,4);assert.equal(zones.zones.find(r=>r.key==='paint').rate,50);assert.equal(zones.zones.find(r=>r.key==='paint').pointsPerShot,1);assert.equal(zones.zones.find(r=>r.key==='leftCorner').pointsPerShot,null);assert.equal(zones.zones.find(r=>r.key==='arc').rate,null);
const hostile=renderTeamDecision({games:1,results:[{date:'2026-11-01',value:0,other:2,label:'<img onerror=alert(1)>'}]});assert.ok(!hostile.includes('<img onerror'));assert.match(hostile,/&lt;img/);
const anonymous={metrics:[{code:'PTS_PER40',eligible:true,label:'Points',value:12,mean:10,median:9,sampleSize:5},{code:'bad',eligible:false,value:1000,mean:10,median:9,sampleSize:3}],strengths:[],opportunities:[]};
for(const locale of ['es','ca','en','fr']){
 assert.deepEqual(Object.keys(DECISION_V101[locale]).sort(),Object.keys(DECISION_V101.es).sort());
 for(const html of [renderTeamDecision(data,locale),renderIndividualDecision(individual,locale),renderActivityDecision('FAMILIES',{career:{}},locale),renderPeerDecision(anonymous,locale),renderShotDecision(shots,locale),renderLineupDecision([{names:['A','B','C','D','E'],minutes:10,games:2,differential:-3}],locale)]){
  assert.match(html,/data-decision-dashboard/);assert.doesNotMatch(html,/undefined|NaN|Infinity|1000/);
 }
 assert.doesNotMatch(renderPeerDecision(anonymous,locale),/Pundefined|PNaN|P0\b/);
}
assert.match(renderPeerDecision({metrics:[]}),/Sin referencia suficiente/);
console.log('DECISION_DASHBOARD_V101_OK');
