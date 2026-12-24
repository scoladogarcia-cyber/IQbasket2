import assert from "node:assert/strict";
import {ratePer40} from "../domain/stats/ValuationRates.js";
assert.equal(ratePer40(117,198),117*40/198);
assert.equal(ratePer40(179,245).toFixed(1),"29.2");
assert.equal(ratePer40(167,257).toFixed(1),"26.0");
assert.equal(ratePer40(-2,10),-8);
assert.equal(ratePer40(0,0),null);
import {familyDashboardModel} from "../domain/commercial/FamilyDashboardV103.js";
import {renderFamilyHero,renderFamilyGuide,renderFamilyHalves,renderFamilyReport,familyReportPermission} from "../views/commercial/FamilyDashboardV103View.js";
import {familyCopy,familyMetricExplanation} from "../locales/familyDashboardV103.js";
const scope=(id,name="Team")=>({team_season_id:id,season_id:"s1",team_name:name,season_name:"2026/27",season_start:"2026-09-01",game_access:true,training_access:true});
export const fixture={allowed:true,seasons:[scope("ts"),scope("empty","Training only")],training:[],games:[18,17,8,7,18,7,1,20,21].map((pir,i)=>({game_id:"g"+i,season_id:"s1",team_season_id:"ts",date:"2026-10-"+String(i+1).padStart(2,"0"),minutes:22,points:0,fg2_made:0,fg2_attempted:0,fg3_made:0,fg3_attempted:0,ft_made:0,ft_attempted:0,off_reb:0,def_reb:0,assists:pir,steals:0,blocks_made:0,blocks_received:0,turnovers:0,fouls_committed:0,fouls_drawn:0}))};
const selection={seasonId:"s1"},source=JSON.stringify(fixture),model=familyDashboardModel(fixture,selection);
assert.equal(model.progress.games,9);assert.equal(model.progress.totals.pir,117);assert.equal(model.progress.averages.pir,13);assert.equal(model.aggregate.values.PIR_PER40,117*40/198);
assert.equal(model.scope.team_season_id,"ts");assert.equal(model.decision.trend.find(x=>x.key==="pir").after,14);assert.ok(model.halves.some(x=>x.code==="PIR_PER40"&&Number.isFinite(x.change)));
assert.deepEqual([model.firstCount,model.secondCount],[4,5]);assert.equal(JSON.stringify(fixture),source);
assert.equal(familyDashboardModel({...fixture,games:fixture.games.map((g,i)=>i===8?{...g,team_season_id:"empty"}:g)},selection).decision.trend.length,0);
assert.equal(familyDashboardModel(fixture,{...selection,from:"2026-10-06"}).decision.trend.length,0);
const missing={...fixture,games:fixture.games.map((g,i)=>i===8?{...g,blocks_received:null}:g)};
assert.equal(familyDashboardModel(missing,selection).decision.trend.some(x=>x.key==="pir"),false);
assert.equal(familyDashboardModel(missing,selection).aggregate.values.PIR_PER40,null);
const denied={...fixture,seasons:[{...fixture.seasons[0],game_access:false},fixture.seasons[1]]};
assert.equal(familyDashboardModel(denied,selection).rows.length,0);
const noGames=familyDashboardModel(fixture,{...selection,teamSeasonId:"empty"});assert.equal(noGames.progress.games,0);assert.equal(noGames.aggregate.values.PIR_PER40,null);
for(const locale of ["es","ca","en","fr"]){
 const own={first_name:"<script>alert(1)</script>"};
 for(const rendered of [renderFamilyHero(model,own,locale),renderFamilyGuide(model,locale),renderFamilyHalves(model,locale),renderFamilyReport(model,own,locale,selection)]){
  assert.doesNotMatch(rendered,/<script>|NaN|undefined|Infinity/);
 }
 assert.ok(familyMetricExplanation("PIR_PER40",locale).includes("40"));
 assert.equal(Object.keys(familyCopy(locale)).length,Object.keys(familyCopy("es")).length);
}
const auth={can:()=>true,canPreview:()=>true,canAccessPlayer:()=>true};
assert.equal(familyReportPermission(auth,{player_id:"p"}).allowed(),true);
assert.equal(familyReportPermission({...auth,canAccessPlayer:()=>false},{player_id:"p"}).allowed(),false);
assert.equal(familyReportPermission({...auth,canPreview:()=>false},{player_id:"p"}).allowed(),false);
console.log("FAMILY_DASHBOARD_V103_OK");
