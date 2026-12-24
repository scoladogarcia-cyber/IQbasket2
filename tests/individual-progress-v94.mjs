import assert from "node:assert/strict";
import {individualProgress,progressSeasons,progressSeries} from "../domain/commercial/IndividualProgressV94.js";
import {INDIVIDUAL_PROGRESS_LOCALES} from "../locales/individualProgressV94.js";
const s=(season_id,team_season_id,season_name,season_start,team_name="Team")=>({season_id,team_season_id,season_name,season_start,team_name,game_access:true,training_access:true});
const game=(game_id,season_id,date,minutes,points)=>({game_id,season_id,team_season_id:season_id==="a"?"a1":game_id==="b2"?"b2":"b1",date,minutes,points,fg2_made:1,fg2_attempted:2,fg3_made:0,fg3_attempted:0,ft_made:0,ft_attempted:0,off_reb:1,def_reb:2,assists:1,steals:0,blocks_made:0,turnovers:1,fouls_committed:1,fouls_drawn:0,blocks_received:0});
const payload={allowed:true,seasons:[s("a","a1","2025/26","2025-09-01"),s("b","b1","2026/27","2026-09-01"),s("b","b2","2026/27","2026-09-01","Second team")],games:[game("a1","a","2025-10-01",20,2),game("b1","b","2026-10-01",10,2),game("b2","b","2026-11-01",30,2),{...game("b3","b","2026-11-03",0,0),fg2_made:0,fg2_attempted:0,off_reb:0,def_reb:0,assists:0,turnovers:0,fouls_committed:0}],training:[{training_session_id:"t1",season_id:"a",team_season_id:"a1",date:"2025-10-01",attendance_status:"PRESENT",minutes:60},{training_session_id:"t2",season_id:"b",team_season_id:"b1",date:"2026-10-01",attendance_status:"PARTIAL",minutes:40}]};
assert.deepEqual(progressSeasons(payload).map(s=>s.id),["b","a"]);
assert.equal(progressSeasons(payload)[0].teams.length,2);
const all=individualProgress(payload),a=individualProgress(payload,{seasonId:"a"}),b=individualProgress(payload,{seasonId:"b"});
assert.deepEqual([all.games,a.games,b.games],[3,1,2]);assert.equal(all.totals.minutes,60);assert.equal(b.totals.minutes,40);assert.equal(b.totals.rebounds,6);assert.equal(b.averages.rebounds,3);assert.equal(b.totals.training,40);
assert.deepEqual(progressSeries(b,"minutes",true).map(x=>x.value),[10,40]);assert.deepEqual(progressSeries(b,"points").map(x=>x.value),[2,2]);
assert.equal(individualProgress(payload,{seasonId:"b",from:"2026-11-01"}).totals.minutes,30);
const missing=individualProgress({...payload,games:[game("m","b","2026-10-01",null,2),game("b2","b","2026-11-01",30,2)]},{seasonId:"b"});
assert.equal(missing.games,null);assert.equal(missing.totals.points,null);assert.deepEqual(progressSeries(missing,"minutes",true).map(x=>x.value),[null,null]);assert.deepEqual(progressSeries(missing,"minutes",false).map(x=>x.value),[null,30]);
const denied=individualProgress({...payload,seasons:[{...payload.seasons[0],game_access:false}]});assert.equal(denied.games,null);assert.equal(denied.totals.points,null);
assert.throws(()=>individualProgress(payload,{seasonId:"bad"}));
assert.throws(()=>individualProgress({...payload,games:[payload.games[0],payload.games[0]]}));
for(const l of ["ca","en","fr"])assert.deepEqual(Object.keys(INDIVIDUAL_PROGRESS_LOCALES[l]),Object.keys(INDIVIDUAL_PROGRESS_LOCALES.es));
console.log("INDIVIDUAL_PROGRESS_V94_OK");

assert.equal(individualProgress(payload,{seasonId:"b",teamSeasonId:"b1"}).totals.minutes,10);
assert.equal(individualProgress(payload,{seasonId:"b",teamSeasonId:"b2"}).totals.minutes,30);
assert.throws(()=>individualProgress(payload,{seasonId:"a",teamSeasonId:"b1"}));

// An action with zero recorded minutes is not a DNP; preserve the uncertainty.
const contradicted=individualProgress({...payload,games:[game("bad","b","2026-10-01",0,2)]},{seasonId:"b"});
assert.equal(contradicted.games,null);assert.equal(contradicted.rows.length,1);assert.equal(contradicted.averages.pir,null);
