-- V102 independent, aggregate-only checks. Run with authorized operator access.
-- All statements are SELECT; no player identities and no historical changes.
with s as (select *,coalesce(points,2*fg2_made+3*fg3_made+ft_made)+coalesce(off_reb,rebounds_offensive,0)+coalesce(def_reb,rebounds_defensive,0)+coalesce(assists,0)+coalesce(steals,0)+coalesce(blocks_made,blocks,0)+coalesce(fouls_drawn,fouls_received,0)-(coalesce(fg2_attempted,0)-coalesce(fg2_made,0))-(coalesce(fg3_attempted,0)-coalesce(fg3_made,0))-(coalesce(ft_attempted,0)-coalesce(ft_made,0))-coalesce(turnovers,0)-coalesce(fouls_committed,0)-coalesce(blocks_received,0) pir from public.player_game_stats)
select count(*) rows,count(distinct game_id) games,count(distinct player_id) players,
 count(*) filter(where evaluation is distinct from pir) valuation_mismatch,
 count(*) filter(where evaluation=0 and pir<>0) legacy_zero,
 count(*) filter(where off_reb is distinct from rebounds_offensive or def_reb is distinct from rebounds_defensive) rebound_alias_conflict,
 count(*) filter(where fouls_drawn is distinct from fouls_received) drawn_alias_conflict,
 count(*) filter(where blocks_made is distinct from blocks) blocks_alias_conflict,
 count(*) filter(where points is distinct from 2*fg2_made+3*fg3_made+ft_made) points_discrepancy,
 count(*) filter(where fg2_made>fg2_attempted or fg3_made>fg3_attempted or ft_made>ft_attempted) invalid_shots,
 count(*) filter(where least(minutes,points,fg2_made,fg2_attempted,fg3_made,fg3_attempted,ft_made,ft_attempted,off_reb,def_reb,assists,steals,blocks_made,blocks_received,turnovers,fouls_committed,fouls_drawn)<0) negative,
 count(*) filter(where minutes=0 and (points+fg2_attempted+fg3_attempted+ft_attempted+off_reb+def_reb+assists+steals+blocks_made+blocks_received+turnovers+fouls_committed+fouls_drawn)>0) zero_min_with_actions,
 count(*) filter(where minutes is null) missing_minutes from s;

with ps as(select game_id,count(*) n,sum(points) pts,sum(minutes) mins from public.player_game_stats group by game_id),
 ev as(select game_id,count(*) n from public.game_events group by game_id),
 per as(select game_id,count(*) n,sum(team_score) pts,sum(opponent_score) opp from public.game_period_scores group by game_id)
select count(*) games,count(*) filter(where g.date is distinct from g.game_date) date_conflict,
 count(*) filter(where g.team_score is distinct from g.our_score or g.opponent_score is distinct from g.opp_score) score_alias_conflict,
 count(*) filter(where g.play_state<>'FINISHED' and ps.n>0) nonfinished_with_stats,
 count(*) filter(where ps.pts<>g.team_score) box_score_conflicts,
 count(*) filter(where per.n>0 and (per.pts<>g.team_score or per.opp<>g.opponent_score)) period_conflicts,
 count(*) filter(where per.n is null) no_periods,count(*) filter(where ev.n is null) no_events,
 count(*) filter(where ps.mins<>5*(g.periods_count*g.period_minutes+5*coalesce(g.overtime_count,0)) and g.play_state='FINISHED') minute_total_conflicts,
 count(*) filter(where g.team_season_id is null or ts.id is null or ts.team_id<>g.team_id) context_conflicts
from public.games g left join ps on ps.game_id=g.id left join ev on ev.game_id=g.id left join per on per.game_id=g.id left join public.team_seasons ts on ts.id=g.team_season_id;

select (select count(*) from public.game_events) events,(select count(*) from public.game_period_scores) periods,
 (select count(*) from public.player_game_stats s left join public.games g on g.id=s.game_id left join public.players p on p.id=s.player_id where g.id is null or p.id is null) orphan_stats,
 (select count(*) from (select game_id,player_id from public.player_game_stats group by 1,2 having count(*)>1) d) dup_stats,
 (select count(*) from public.game_events e left join public.games g on g.id=e.game_id left join public.players p on p.id=e.player_id where g.id is null or (e.player_id is not null and p.id is null)) orphan_events,
 (select count(*) from (select game_id,client_event_key from public.game_events where client_event_key is not null group by 1,2 having count(*)>1) d) dup_event_keys,
 (select count(*) from public.game_events where coord_x not between 0 and 100 or coord_y not between 0 and 100) out_of_range_coords;

select count(*) records,count(*) filter(where g.id is null) orphan_team_stats,
 count(*) filter(where t.points is distinct from g.team_score) score_conflict,
 count(*) filter(where t.opp_points is distinct from g.opponent_score) opp_score_conflict
from public.team_game_stats t left join public.games g on g.id=t.game_id;

select count(*) sessions,count(*) filter(where duration_minutes is null) missing_duration,
 count(*) filter(where duration_minutes<0) negative_duration,
 count(*) filter(where start_time is not null and end_time is not null and duration_minutes is distinct from extract(epoch from (end_time-start_time))/60) time_duration_mismatch
from public.training_sessions;
select count(*) participants,count(*) filter(where t.id is null or p.id is null) orphan,
 count(*) filter(where a.team_season_id<>t.team_season_id) context_mismatch,
 count(*) filter(where a.attendance_status in ('PRESENT','PARTIAL') and a.participated_minutes is null) attendance_missing_minutes,
 count(*) filter(where a.participated_minutes<0) negative_minutes,
 count(*) filter(where a.attendance_status in ('ABSENT','EXCUSED') and a.participated_minutes>0) absent_with_minutes,
 count(*) filter(where a.participated_minutes>coalesce(a.duration_override_minutes,t.duration_minutes)) over_duration
from public.training_participants a left join public.training_sessions t on t.id=a.training_session_id left join public.players p on p.id=a.player_id;
select count(*) records,count(*) filter(where e.id is null) orphan,
 count(*) filter(where s.team_season_id<>e.team_season_id) context_mismatch,
 count(*) filter(where score<scale_min or score>scale_max) outside_scale
from public.player_evaluation_scores s left join public.player_evaluations e on e.id=s.evaluation_id;

-- Match event counts are evidence coverage, not an instruction to overwrite an acta.
-- "attempted" may be legacy made; follow GameEventCatalog.js.
with normalized as (
 select game_id,player_id,case
 when action_type='fg2_attempted' and (made or points=2) then 'fg2_made'
 when action_type='fg3_attempted' and (made or points=3) then 'fg3_made'
 when action_type='ft_attempted' and (made or points=1) then 'ft_made' else action_type end a
 from public.game_events where player_id is not null
), e as (
 select game_id,player_id,
 count(*) filter(where a='fg2_made') fg2m,count(*) filter(where a in ('fg2_made','fg2_attempted')) fg2a,
 count(*) filter(where a='fg3_made') fg3m,count(*) filter(where a in ('fg3_made','fg3_attempted')) fg3a,
 count(*) filter(where a='ft_made') ftm,count(*) filter(where a in ('ft_made','ft_attempted')) fta,
 count(*) filter(where a='off_reb') oreb,count(*) filter(where a='def_reb') dreb,
 count(*) filter(where a='assists') ast,count(*) filter(where a='steals') stl,
 count(*) filter(where a='blocks_made') blk,count(*) filter(where a='blocks_received') ba,
 count(*) filter(where a='turnovers') tov,count(*) filter(where a='fouls_committed') fc,
 count(*) filter(where a='fouls_drawn') fd from normalized group by 1,2
)
select count(*) records_with_events,
 count(*) filter(where (s.fg2_made,s.fg2_attempted,s.fg3_made,s.fg3_attempted,s.ft_made,s.ft_attempted)
  is distinct from (e.fg2m,e.fg2a,e.fg3m,e.fg3a,e.ftm,e.fta)) shooting_mismatch,
 count(*) filter(where (s.off_reb,s.def_reb,s.assists,s.steals,s.blocks_made,s.blocks_received,s.turnovers,s.fouls_committed,s.fouls_drawn)
  is distinct from (e.oreb,e.dreb,e.ast,e.stl,e.blk,e.ba,e.tov,e.fc,e.fd)) other_mismatch,
 count(*) filter(where s.game_id is null) event_player_without_stat
from e left join public.player_game_stats s using(game_id,player_id);

select count(*) records,count(*) filter(where p.id is null) orphan,
 count(*) filter(where t.team_season_id<>p.team_season_id) context_mismatch,
 count(*) filter(where target_score<scale_min or target_score>scale_max) outside_scale
from public.player_objective_targets t left join public.player_objective_profiles p on p.id=t.profile_id;
