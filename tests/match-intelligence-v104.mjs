import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildMatchIntelligence,matchEvidence,scenarioReference,ownScenarioReference,simulateMatch,reviewScenario,personalMatchIntelligence} from "../domain/stats/MatchIntelligenceV104.js";
import {renderTeamMatchIntelligence,renderPersonalMatchIntelligence,renderMatchReport} from "../views/commercial/MatchIntelligenceV104View.js";
export const fixture=()=>{
 const games=Array.from({length:7},(_,i)=>({id:"g"+i,date:"2026-10-"+(10+i),opponent:i<3?"Rival A":"Rival B",periods_count:4,period_minutes:10,overtime_count:0,play_state:i===6?"SCHEDULED":"FINISHED",team_score:60,opponent_score:50}));
 games[6].opponent="Rival A";games[6].team_score=null;games[6].opponent_score=null;
 const stats=games.slice(0,6).flatMap(g=>Array.from({length:5},(_,i)=>({game_id:g.id,player_id:"p"+i,team_season_id:"ts",season_id:"s1",date:g.date,minutes:40,points:12,fg2_made:3,fg2_attempted:7,fg3_made:1,fg3_attempted:3,ft_made:3,ft_attempted:4,off_reb:2,def_reb:3,turnovers:2,assists:1,steals:1,blocks_made:0,blocks_received:0,fouls_committed:1,fouls_drawn:1})));
 const aggregates=games.slice(0,6).map(g=>({game_id:g.id,opp_points:50,opp_fg2_made:15,opp_fg2_attempted:35,opp_fg3_made:5,opp_fg3_attempted:15,opp_ft_made:5,opp_ft_attempted:10,opp_fg_attempted:50,opp_off_reb:8,opp_def_reb:17,opp_turnovers:12}));
 const snapshot={allowed:true,seasons:[{season_id:"s1",team_season_id:"ts",game_access:true}],games:stats.filter(r=>r.player_id==="p0"),training:[]};
 return {games,stats,aggregates,snapshot};
};
const {games,stats,aggregates,snapshot}=fixture();
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
const model=buildMatchIntelligence(games,stats,aggregates),s=model.summary;
assert.equal(s.ownCount,6);assert.equal(s.rivalCount,6);assert.equal(s.pairCount,6);assert.equal(s.games,6);
near(model.rows[0].ownPoss,58.8);near(model.rows[0].rivalPoss,58.4);
near(s.ortg,6000/58.8);near(s.drtg,5000/58.4);near(s.net,6000/58.8-5000/58.4);near(s.pace40,58.6);
near(s.ownFactors.efg,45);near(s.ownFactors.tov,100*10/68.8);near(s.ownFactors.orb,100*10/27);near(s.ownFactors.ftr,40);
const missing=buildMatchIntelligence(games,stats,[]);assert.equal(missing.summary.net,null);assert.equal(missing.summary.drtg,null);assert.equal(missing.summary.pace40,null);assert.equal(missing.summary.ownCount,6);
near(missing.summary.defenseProxy,5000/58.8);near(ownScenarioReference(missing,"g6").pace,58.8);assert.equal(ownScenarioReference(missing,"g2"),null);
// A closed, reconciled score plus observed opponent rebounds/losses is enough
// to recover recorded rebound shares, not opponent shot attempts/ratings.
const events=[
 ...Array.from({length:25},(_,i)=>({id:"point-"+i,game_id:"g0",action_type:"opp_pts",points:2})),
 ...Array.from({length:17},(_,i)=>({id:"dr-"+i,game_id:"g0",action_type:"opp_dreb",points:0})),
 ...Array.from({length:8},(_,i)=>({id:"or-"+i,game_id:"g0",action_type:"opp_oreb",points:0})),
 ...Array.from({length:12},(_,i)=>({id:"tov-"+i,game_id:"g0",action_type:"opp_tov",points:0}))
];
const pbp=buildMatchIntelligence(games,stats,[],events);
assert.equal(pbp.summary.rivalCount,0);assert.equal(pbp.summary.pairCount,0);
assert.equal(pbp.summary.net,null);near(pbp.summary.netProxy,1000/58.8);
near(pbp.summary.recorded.ownOrb,100*10/27);near(pbp.summary.recorded.rivalOrb,100*8/23);
assert.equal(pbp.summary.recorded.games,1);assert.equal(pbp.summary.recorded.ownOrbCount,1);assert.equal(pbp.summary.recorded.rivalTurnovers,12);
const pbpHtml=renderTeamMatchIntelligence(pbp,"es");
assert.match(pbpHtml,/Defensa aproximada/);assert.match(pbpHtml,/Balance aproximado/);assert.match(pbpHtml,/Rebotes y pérdidas registrados/);assert.match(pbpHtml,/n=1/);
assert.doesNotMatch(pbpHtml,/N\/D/,"All own metrics may be shown without an empty N/D opponent column");
assert.equal(buildMatchIntelligence(games,stats,[],events.slice(1)).summary.recorded.games,0,"Incomplete score is not a trusted event sample");
assert.equal(buildMatchIntelligence(games,stats,[],[...events,events[0]]).summary.recorded.games,0,"Duplicate PBP does not inflate counts");
assert.equal(buildMatchIntelligence(games,stats,[],events.filter(e=>e.action_type!=="opp_tov")).summary.recorded.rivalTurnovers,null,"Absence of a category is not zero");
assert.equal(buildMatchIntelligence(games,stats,[],events.map(e=>({...e,game_id:"wrong"}))).summary.recorded.games,0,"Other games cannot contaminate the sample");
const mismatch=matchEvidence(games[0],stats,{...aggregates[0],opp_fg_attempted:0});assert.equal(mismatch.rivalPoss,null);
assert.equal(matchEvidence(games[0],stats.map(r=>r.game_id==="g0"&&r.player_id==="p0"?{...r,turnovers:null}:r),aggregates[0]).ownPoss,null);
assert.equal(matchEvidence(games[0],stats.filter(r=>r.player_id!=="p0"),aggregates[0]).ownPoss,null);
assert.equal(matchEvidence({...games[0],capture_detail:"RESULT_ONLY"},stats,aggregates[0]).ownPoss,null);
assert.equal(matchEvidence({...games[0],play_state:"LIVE"},stats,aggregates[0]).ownPoss,null);
assert.equal(matchEvidence(games[0],[...stats,stats[0]],aggregates[0]).ownPoss,null);
assert.equal(matchEvidence(games[0],stats,aggregates[1]).rivalPoss,null);
assert.equal(buildMatchIntelligence(games,stats,[...aggregates,aggregates[0]]).rows[0].rivalPoss,null);
assert.throws(()=>buildMatchIntelligence([...games,games[0]],stats,aggregates),/DUPLICATE/);
const ref=scenarioReference(model,"g6");assert.equal(ref.ownCount,3);assert.equal(ref.opponentCount,3);near(ref.pace,58.6);near(ref.attack,6000/58.8);near(ref.defense,5000/58.4);
assert.equal(scenarioReference(model,"g3").pace,null,"No future or same-day observations");
assert.equal(simulateMatch({pace:"",attack:90,defense:75}),null);
assert.equal(simulateMatch({pace:64,attack:90,defense:75}).total,105.6);
const review=reviewScenario({pace:64,attack:90,defense:75},model.rows[0]);near(review.error,review.paceEffect+review.efficiencyEffect);
assert.equal(reviewScenario({pace:64,attack:90,defense:75},{...model.rows[0],duration:45}),null);
const privateModel=personalMatchIntelligence(snapshot,{seasonId:"s1",teamSeasonId:"ts"});assert.equal(privateModel.games,6);near(privateModel.points40,12);near(privateModel.efg,45);assert.ok(privateModel.trend);
assert.equal(personalMatchIntelligence({...snapshot,seasons:[{...snapshot.seasons[0],game_access:false}]},{}),null);
assert.equal(personalMatchIntelligence({...snapshot,games:snapshot.games.map(r=>({...r,team_season_id:"other"}))},{}),null);
assert.equal(personalMatchIntelligence(snapshot,{from:"2026-10-12",to:"2026-10-13"}).games,2);
assert.equal(personalMatchIntelligence({...snapshot,games:[...snapshot.games,snapshot.games[0]]},{}),null);
for(const locale of ["es","ca","en","fr"]){
 const coach=renderTeamMatchIntelligence(model,locale,{coach:true}),team=renderTeamMatchIntelligence(model,locale),family=renderPersonalMatchIntelligence(snapshot,{},locale,{family:true}),player=renderPersonalMatchIntelligence(snapshot,{},locale);
 assert.match(coach,/data-mi-save/);assert.doesNotMatch(team,/data-mi-save/);assert.match(family,/data-match-intelligence="family"/);assert.match(player,/data-match-intelligence="player"/);
 assert.doesNotMatch(family,/data-mi-input|Rival A|Rival B|p0/);assert.doesNotMatch(player,/data-mi-input|Rival A|Rival B|p0/);
 assert.match(renderMatchReport(model,locale),/data-match-intelligence="report"/);
}
const service=readFileSync(new URL("../services/commercial/PackageDashboardService.js",import.meta.url),"utf8");
assert.match(service,/ADVANCED_READ/);assert.match(service,/packageAccess\.has\("TEAMS",scope/);assert.match(service,/team_game_stats/);
console.log("MATCH_INTELLIGENCE_V104_OK: totals, coverage, scope, paired ratings, leakage-free history, scenario, review, three audience projections");
