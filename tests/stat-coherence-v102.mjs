import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BoxScoreCalculator } from "../domain/stats/BoxScoreCalculator.js";
import { PlayerGameStats } from "../domain/entities/PlayerGameStats.js";
import { individualProgress, progressSeries } from "../domain/commercial/IndividualProgressV94.js";
import { individualDecisionModel } from "../domain/commercial/DecisionDashboardV101.js";
import { orderPlayerStatsByGameDate } from "../domain/stats/StatScopeV81.js";
import { buildActaRows,buildBoxScoreRows } from "../services/reports/MatchWorkbookExportV60.js";
import { aggregatePlayerStats } from "../domain/stats/BenchmarkEngine.js";
// Anonymous reproduction of the reported acta. Old fields intentionally stale.
const row={game_id:"latest",player_id:"p",date:"2026-12-19",game_date:"2026-12-21",
 season_id:"s",team_season_id:"ts",opponent:"Opponent",minutes:15,points:6,fg2_made:3,fg2_attempted:4,
 fg3_made:0,fg3_attempted:0,ft_made:0,ft_attempted:0,off_reb:2,def_reb:5,rebounds_offensive:0,
 rebounds_defensive:0,assists:7,steals:4,blocks:0,blocks_made:0,blocks_received:0,turnovers:2,
 fouls_committed:0,fouls_drawn:0,fouls_received:0,evaluation:0,efg_pct:0,true_shooting_pct:0};
const earlier={...row,game_id:"earlier",date:"2026-12-12",points:0,fg2_made:0,fg2_attempted:0,off_reb:0,def_reb:0,assists:0,steals:0,turnovers:0};
const data={allowed:true,seasons:[{season_id:"s",team_season_id:"ts",team_name:"Team",season_start:"2026-09-01",game_access:true,training_access:true}],games:[row,earlier],training:[]};
assert.equal(BoxScoreCalculator.calculatePlayerBoxScore(row).pir,21);
assert.equal(PlayerGameStats.fromJSON(row).pir,21);
assert.equal(PlayerGameStats.fromJSON(row).totalRebounds,7);
assert.equal(aggregatePlayerStats([row]).values.PIR_PER40,56);
const result=individualProgress(data,{seasonId:"s"});
assert.deepEqual(progressSeries(result,"pir").map(r=>r.value),[0,21]);
assert.equal(result.rows.at(-1).opponent,"Opponent");
assert.equal(result.averages.pir,10.5);
assert.equal(individualDecisionModel(result).metrics.find(r=>r.key==="pir").series.at(-1).value,21);
assert.deepEqual(orderPlayerStatsByGameDate([row,earlier],[{id:"latest",date:row.date,game_date:row.game_date},{id:"earlier",date:earlier.date}]).map(r=>r.game_id),["earlier","latest"]);
const report={game:{id:"latest",date:row.date,team_score:6,opponent_score:0},stats:[row]};
const [headers,values]=buildBoxScoreRows([report]),[actaHeaders,actaValues]=buildActaRows([report]);
assert.equal(values[headers.indexOf("VAL")],21);
assert.equal(actaValues[actaHeaders.indexOf("VAL")],21);
assert.equal(values[headers.indexOf("eFG_%")],75);
assert.equal(values[headers.indexOf("TS_%")],75);
assert.equal(row.evaluation,0,"original evidence is not changed");
const migration=readFileSync(new URL("../supabase/migrations/20261224090000_stat_coherence_v102.sql",import.meta.url),"utf8");
assert.match(migration,/coalesce\(ps.off_reb,ps.rebounds_offensive,0\)/);
assert.match(migration,/security_invoker=true/);
assert.match(migration,/V102_PIR_REHEARSAL_FAILED/);
assert.doesNotMatch(migration,/\bupdate\s+public\.player_game_stats\b/i);
console.log("V102: one canonical PIR, exact chronological history, Excel, benchmark and non-destructive DB contract OK");
