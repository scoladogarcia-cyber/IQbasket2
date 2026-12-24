# V102 · Statistical coherence and data integrity

Source of truth: the authorized player/match acta counters, not the legacy
`evaluation` or duplicate rebound/foul/score fields. PIR is points, offensive
and defensive rebounds, assists, steals, blocks made and fouls drawn, minus
missed field/free throws, turnovers, committed fouls and blocks received.
FIBA EFF is distinct. Per-game, season average, cumulative and per-40 values
are separate, with explicit denominators and period scope.

- `domain/stats/StatScopeV81.js`: deterministic match-date ordering by match ID.
- `domain/entities/PlayerGameStats.js`: canonical derived impact on read.
- `domain/commercial/IndividualProgressV94.js`: contradictory participation
  is not discarded as a DNP; preserve uncertainty and keep raw records intact.
- Player, family, legacy report and decision dashboards: date-ordered history,
  latest actual value separated visually from average and cumulative results.
- XLSX acta and box score: compute PIR and shooting percentages from acta
  counters, not stale stored valuations/percentages.
- Supabase V102: match date first across the identified family/development
  projections, canonical rebounds and blocks in passport evidence, opponent in
  authorized history. Recompute the legacy PIR compatibility value on future
  inserts/updates only; existing actas and play-by-play remain untouched.
  The migration is transactional and rehearses its trigger on a temporary table.
- `scripts/audit-statistical-coherence-v102.sql`: read-only, aggregate audit
  for match/acta IDs, duplicate and orphan rows, aliases, scoring, periods,
  playing time, play-by-play evidence, training participation, passport scores
  and objective targets. Run each SELECT separately in an authorized SQL console.
- `tests/stat-coherence-v102.mjs`: anonymous 21-PIR regression across individual
  history, entity, dashboard, benchmarking, XLSX and migration contract.

## Manual reconciliation

Conflicting historical aliases, incomplete play-by-play, scheduled matches with
acta, minutes contradicting recorded actions, period mismatch or opponent
aggregate mismatch are evidence-quality flags, not automatic corrections.
Review source (official acta, video, manually recorded minutes) before any
write. Never reconstruct missing events or close matches automatically. The
audit does not certify external benchmarks, unrecorded actions, every RBAC
permutation, nor the factual accuracy of manually recorded evaluations.
