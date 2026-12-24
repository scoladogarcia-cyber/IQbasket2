/** Family-facing, read-only evidence. Never infer ability, motivation or causes
 * from statistics. Team/season scope comes exclusively from authorized history. */
import { individualProgress } from "./IndividualProgressV94.js";
import { individualDecisionModel } from "./DecisionDashboardV101.js";
import { aggregatePlayerStats, benchmarkParticipation, buildSelfBenchmark } from "../stats/BenchmarkEngine.js";
import { inPeriod } from "./PackageDashboardMetrics.js";

export function familyDashboardModel(history, selection = {}) {
  const progress = individualProgress(history, selection);
  const scopes = history.seasons.filter(s => s.game_access === true &&
    (!selection.seasonId || s.season_id === selection.seasonId) &&
    (!selection.teamSeasonId || s.team_season_id === selection.teamSeasonId));
  const ids = new Set(scopes.map(s => s.team_season_id));
  const activeIds=new Set(progress.rows.map(r=>r.id));
  const rows = history.games.filter(r => activeIds.has(r.game_id) && ids.has(r.team_season_id) &&
    inPeriod(r, selection.from, selection.to)).filter(benchmarkParticipation)
    .sort((a,b) => String(a.date).localeCompare(String(b.date)) || String(a.game_id).localeCompare(String(b.game_id)));
  const contextIds = new Set(rows.map(r => r.team_season_id));
  const scope = contextIds.size === 1 ? scopes.find(s => contextIds.has(s.team_season_id)) : null;
  const decision = individualDecisionModel(progress);
  const aggregate = aggregatePlayerStats(rows);
  const validHalves = scope && rows.length >= 6 && progress.games !== null &&
    rows.every(r => /^\d{4}-\d{2}-\d{2}$/.test(String(r.date)));
  const split = Math.floor(rows.length/2);
  const halves = validHalves ? buildSelfBenchmark({earlyStats:rows.slice(0,split),recentStats:rows.slice(split)}) : [];
  // Compare observable actions only, not playing time as an indicator of talent.
  // Ignore negligible changes (less than half an action per game).
  const trends = decision.trend.filter(r => r.key !== "minutes" && Math.abs(r.change) >= 0.5);
  const priority = ["assists","rebounds","points","pir"];
  const ranked = trends.sort((a,b) => priority.indexOf(a.key)-priority.indexOf(b.key));
  return {progress,decision,scope,rows,aggregate,halves,firstCount:split,secondCount:rows.length-split,contextCount:contextIds.size,
    strengths:ranked.filter(r=>r.change>0).slice(0,2),
    opportunities:ranked.filter(r=>r.change<0).slice(0,2)};
}
