-- V94: common sporting history for family and player dashboards; no sporting writes.
begin;
create function iq_private.individual_progress_v94(p_player_id uuid,p_mode text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare admin boolean; self_access boolean; family_games boolean:=false; family_training boolean:=false; result jsonb;
begin
 if auth.uid() is null or not public.iq_account_is_active() or p_player_id is null or p_mode is null or p_mode not in ('PLAYERS','FAMILIES') then raise exception 'INDIVIDUAL_PROGRESS_DENIED' using errcode='42501';end if;
 admin:=public.iq_v3_is_global_superadmin();
 self_access:=iq_private.player_journey_is_self(p_player_id) or exists(select 1 from public.player360_subject_relationships r where r.user_id=auth.uid() and r.player_id=p_player_id and r.relationship_type='SELF' and r.status='ACTIVE' and r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()));
 if p_mode='FAMILIES' and not admin then
  if not iq_private.family_has_active_relation(auth.uid(),p_player_id) or not coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'PLAYER_PROFILE',1)->>'allowed')::boolean,false) then raise exception 'INDIVIDUAL_PROGRESS_DENIED' using errcode='42501';end if;
  family_games:=coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'GAME_HISTORY',1)->>'allowed')::boolean,false) and coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_STATS',1)->>'allowed')::boolean,false);
  family_training:=coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'GAME_HISTORY',1)->>'allowed')::boolean,false) or coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_TIMELINE',1)->>'allowed')::boolean,false);
 end if;
 with evidence_contexts as (
  select team_season_id from public.roster_memberships where player_id=p_player_id
  union select g.team_season_id from public.player_game_stats ps join public.games g on g.id=ps.game_id where ps.player_id=p_player_id
  union select authorization_context_id from public.iq_passport_training_minutes_v68 where player_id=p_player_id
 ), authorized as materialized (
  select ts.id as team_season_id,ts.season_id,t.name as team_name,sc.name as season_name,sc.start_date as season_start,
    case when admin then true when p_mode='FAMILIES' then family_games else true end as game_access,
    case when admin then true when p_mode='FAMILIES' then family_training else true end as training_access
  from evidence_contexts ec join public.team_seasons ts on ts.id=ec.team_season_id join public.teams t on t.id=ts.team_id join public.season_catalog sc on sc.id=ts.season_id
  where admin or (p_mode='FAMILIES' and (family_games or family_training)) or (p_mode='PLAYERS' and
    (self_access or public.iq_v4_can_access_player_passport(p_player_id,ts.id)) and coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,ts.id,'PLAYER_PASSPORT',1)->>'allowed')::boolean,false))
 ), game_rows as (
  select g.id as game_id,a.season_id,a.team_season_id,coalesce(g.game_date,g.date) as date,
  ps.minutes,ps.points,ps.fg2_made,ps.fg2_attempted,ps.fg3_made,ps.fg3_attempted,ps.ft_made,ps.ft_attempted,
  ps.off_reb,ps.def_reb,ps.rebounds_offensive,ps.rebounds_defensive,ps.assists,ps.steals,ps.blocks,ps.blocks_made,ps.blocks_received,ps.turnovers,ps.fouls_committed,ps.fouls_drawn,ps.fouls_received
  from authorized a join public.games g on g.team_season_id=a.team_season_id join public.player_game_stats ps on ps.game_id=g.id and ps.player_id=p_player_id
  where a.game_access and (upper(g.play_state)='FINISHED' or (nullif(g.play_state,'') is null and upper(g.status) in ('FINALIZADO','FINISHED','COMPLETED','CLOSED','FINAL')))
 ), training_rows as (
  select v.training_session_id,a.season_id,a.team_season_id,v.session_date as date,v.attendance_status,
  case when v.attendance_status in ('PRESENT','PARTIAL') and (v.participated_minutes is null or v.duration_minutes is null) then null else v.accredited_minutes end as minutes,
  v.session_kind,v.classification_review
  from authorized a join public.iq_passport_training_minutes_v68 v on v.authorization_context_id=a.team_season_id and v.player_id=p_player_id
  where a.training_access and v.session_status='COMPLETED' and v.session_date<=current_date
 )
 select jsonb_build_object('allowed',true,'seasons',coalesce((select jsonb_agg(to_jsonb(a) order by a.season_start desc,a.team_name,a.team_season_id) from authorized a),'[]'::jsonb),
 'games',coalesce((select jsonb_agg(to_jsonb(g) order by g.date,g.game_id) from game_rows g),'[]'::jsonb),
 'training',coalesce((select jsonb_agg(to_jsonb(t) order by t.date,t.training_session_id) from training_rows t),'[]'::jsonb)) into result;
 if not admin and p_mode='PLAYERS' and jsonb_array_length(result->'seasons')=0 then raise exception 'INDIVIDUAL_PROGRESS_DENIED' using errcode='42501';end if;
 if not admin and p_mode='FAMILIES' and not (family_games or family_training) then raise exception 'INDIVIDUAL_PROGRESS_DENIED' using errcode='42501';end if;
 return result;
end $$;
revoke all on function iq_private.individual_progress_v94(uuid,text) from public,anon,authenticated;
grant execute on function iq_private.individual_progress_v94(uuid,text) to authenticated;
create function public.iq_v94_individual_progress(p_player_id uuid,p_mode text)
returns jsonb language sql stable security invoker set search_path='' as $$ select iq_private.individual_progress_v94(p_player_id,p_mode) $$;
revoke all on function public.iq_v94_individual_progress(uuid,text) from public,anon,authenticated;
grant execute on function public.iq_v94_individual_progress(uuid,text) to authenticated;
commit;