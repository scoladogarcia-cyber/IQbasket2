-- DRAFT ONLY. Exact reviewed read/feedback paths, preserving existing checks.
-- Fail rather than replacing an unexpected deployed function revision.
begin;
do $guard$ begin
 if md5(pg_get_functiondef('iq_private.individual_progress_v94(uuid,text)'::regprocedure))<>'f05a926a216c4b01ce9018ec0933c422' then raise exception 'V95_RPC_BASELINE_CHANGED:individual_progress_v94';end if;
 if md5(pg_get_functiondef('iq_private.family_dashboard_period_v91(uuid,uuid,date,date)'::regprocedure))<>'46b7f00ca1861b3ffac81f3b3a9b8cb5' then raise exception 'V95_RPC_BASELINE_CHANGED:family_dashboard_period_v91';end if;
 if md5(pg_get_functiondef('iq_private.training_staff_feedback_v93(uuid)'::regprocedure))<>'7796a8e4befb20f9abc354bbb48da893' then raise exception 'V95_RPC_BASELINE_CHANGED:training_staff_feedback_v93';end if;
 if md5(pg_get_functiondef('iq_private.training_coach_save_v93(uuid,jsonb,boolean)'::regprocedure))<>'14284ceb28ec0f75a90139df6a3ea7ef' then raise exception 'V95_RPC_BASELINE_CHANGED:training_coach_save_v93';end if;
 if md5(pg_get_functiondef('iq_private.training_self_owner_v93(uuid)'::regprocedure))<>'31c3aa00e99681b7fd707f30b81f7120' then raise exception 'V95_RPC_BASELINE_CHANGED:training_self_owner_v93';end if;
 if md5(pg_get_functiondef('public.iq_v8_family_player_passport(uuid)'::regprocedure))<>'e27fb41ede8ec319140d5f2fb87aaf8c' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v8_family_player_passport';end if;
 if md5(pg_get_functiondef('public.iq_v70_family_passport_brief(uuid)'::regprocedure))<>'41deca5d8493cb7653f1f0d56d6d32a1' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v70_family_passport_brief';end if;
 if md5(pg_get_functiondef('public.iq_v8_family_player360_snapshot(uuid,uuid)'::regprocedure))<>'66b5e7406c6bb3201da5a86779ee30ab' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v8_family_player360_snapshot';end if;
 if md5(pg_get_functiondef('public.iq_v10_family_development_context(uuid,uuid)'::regprocedure))<>'913a5e9bd862a7d512a93325eac151f7' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v10_family_development_context';end if;
 if md5(pg_get_functiondef('public.iq_v13_game_play_state_snapshot(uuid)'::regprocedure))<>'05a977b6ce7e1241401ad6920279ebc5' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v13_game_play_state_snapshot';end if;
 if md5(pg_get_functiondef('public.iq_v61_game_capture_rebase_status(uuid,bigint)'::regprocedure))<>'431451478c40b99f8dd93ddb57f4e68a' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v61_game_capture_rebase_status';end if;
 if md5(pg_get_functiondef('public.iq_v57_resolve_training_players(uuid,uuid[])'::regprocedure))<>'020aadde7a0173f0d8e79b231995e335' then raise exception 'V95_RPC_BASELINE_CHANGED:iq_v57_resolve_training_players';end if;
end;$guard$;
CREATE OR REPLACE FUNCTION iq_private.individual_progress_v94(p_player_id uuid, p_mode text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare admin boolean; self_access boolean; family_games boolean:=false; family_training boolean:=false; result jsonb;
begin
 if auth.uid() is null or not public.iq_account_is_active() or p_player_id is null or p_mode is null or p_mode not in ('PLAYERS','FAMILIES') then raise exception 'INDIVIDUAL_PROGRESS_DENIED' using errcode='42501';end if;
 admin:=public.iq_v3_is_global_superadmin();
 self_access:=iq_private.player_journey_is_self(p_player_id) or exists(select 1 from public.player360_subject_relationships r where r.user_id=auth.uid() and r.player_id=p_player_id and r.relationship_type='SELF' and r.status='ACTIVE' and r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()));
 if p_mode='FAMILIES' and not admin then
  if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,null) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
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
    iq_private.commercial_player_gate_v95('PLAYER_HOME',p_player_id,ts.id) and (self_access or public.iq_v4_can_access_player_passport(p_player_id,ts.id)) and coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,ts.id,'PLAYER_PASSPORT',1)->>'allowed')::boolean,false))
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
end $function$;

CREATE OR REPLACE FUNCTION iq_private.family_dashboard_period_v91(p_player_id uuid, p_team_season_id uuid DEFAULT NULL::uuid, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_history boolean;
 v_stats boolean;
 v_training boolean;
 v_games jsonb:=null;
 v_training_summary jsonb:=null;
 v_recent jsonb:='[]'::jsonb;
 v_upcoming jsonb:='[]'::jsonb;
 v_seasons jsonb:='[]'::jsonb;
begin
 -- No admin-only bypass: a family dashboard always requires a verified personal relationship.
 if auth.uid() is null or p_player_id is null or not public.iq_account_is_active()
    or not iq_private.family_has_active_relation(auth.uid(),p_player_id) then
   raise exception 'FAMILY_PLAYER_ACCESS_DENIED' using errcode='42501';
 end if;
 if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,p_team_season_id) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
 if not coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'PLAYER_PROFILE',1)->>'allowed')::boolean,false) then
   raise exception 'FAMILY_PROFILE_NOT_INCLUDED' using errcode='42501';
 end if;
 if p_from is not null and p_to is not null and p_from>p_to then
   raise exception 'DASHBOARD_INVALID_PERIOD' using errcode='22023';
 end if;
 v_history:=coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'GAME_HISTORY',1)->>'allowed')::boolean,false);
 v_stats:=coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_STATS',1)->>'allowed')::boolean,false);
 v_training:=v_history or coalesce((public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_TIMELINE',1)->>'allowed')::boolean,false);
 -- The selector may expose only this child's own recorded team-season contexts.
 if v_history or v_training then
   select coalesce(jsonb_agg(to_jsonb(x) order by x.season_start desc nulls last,x.team_name),'[]'::jsonb)
   into v_seasons
   from (
     select distinct ts.id as team_season_id,t.name as team_name,sc.name as season_name,sc.start_date as season_start
     from public.roster_memberships rm
     join public.team_seasons ts on ts.id=rm.team_season_id
     join public.teams t on t.id=ts.team_id
     join public.season_catalog sc on sc.id=ts.season_id
     where rm.player_id=p_player_id
   ) x;
 end if;
 if p_team_season_id is not null and not exists (
   select 1 from jsonb_array_elements(v_seasons) as item
   where item->>'team_season_id'=p_team_season_id::text
 ) then
   raise exception 'FAMILY_SEASON_ACCESS_DENIED' using errcode='42501';
 end if;
 if v_history and v_stats then
   -- Count only confirmed minutes on the court; retain unknowns instead of treating them as zero.
   select jsonb_build_object(
     'games',case when count(*) filter(where pgs.minutes is null)>0 then null else count(*) filter(where pgs.minutes>0) end,
     'minutes',case when count(*) filter(where pgs.minutes is null)>0 then null else coalesce(sum(pgs.minutes) filter(where pgs.minutes>0),0) end
   ) into v_games
   from public.player_game_stats pgs join public.games g on g.id=pgs.game_id
   where pgs.player_id=p_player_id and upper(coalesce(g.play_state,''))='FINISHED'
     and (p_team_season_id is null or g.team_season_id=p_team_season_id)
     and (p_from is null or coalesce(g.game_date,g.date)>=p_from)
     and (p_to is null or coalesce(g.game_date,g.date)<=p_to);
   select coalesce(jsonb_agg(to_jsonb(x) order by x.date desc nulls last,x.game_id),'[]'::jsonb) into v_recent
   from (
     select g.id as game_id,coalesce(g.game_date,g.date) as date,pgs.minutes
     from public.player_game_stats pgs join public.games g on g.id=pgs.game_id
     where pgs.player_id=p_player_id and upper(coalesce(g.play_state,''))='FINISHED'
       and (pgs.minutes>0 or pgs.minutes is null)
       and (p_team_season_id is null or g.team_season_id=p_team_season_id)
       and (p_from is null or coalesce(g.game_date,g.date)>=p_from)
       and (p_to is null or coalesce(g.game_date,g.date)<=p_to)
     order by coalesce(g.game_date,g.date) desc nulls last,g.id
     limit 12
   ) x;
 end if;
 if v_training then
   select jsonb_build_object(
     'sessions',count(*) filter(where v.attendance_status in ('PRESENT','PARTIAL')),
     'accredited_minutes',case when count(*) filter(where v.attendance_status in ('PRESENT','PARTIAL') and (v.participated_minutes is null or v.duration_minutes is null))>0 then null else coalesce(sum(v.accredited_minutes),0) end,
     'attendance_pct',round(100.0*count(*) filter(where v.attendance_status in ('PRESENT','PARTIAL'))/nullif(count(*) filter(where v.attendance_status in ('PRESENT','PARTIAL','ABSENT','EXCUSED')),0),1)
   ) into v_training_summary
   from public.iq_passport_training_minutes_v68 v
   where v.player_id=p_player_id and v.session_status='COMPLETED' and v.session_date<=current_date
     and (p_team_season_id is null or v.authorization_context_id=p_team_season_id)
     and (p_from is null or v.session_date>=p_from)
     and (p_to is null or v.session_date<=p_to);
   select coalesce(jsonb_agg(to_jsonb(x) order by x.session_date,x.session_id),'[]'::jsonb) into v_upcoming
   from (
     select distinct ts.id as session_id,ts.session_date,ts.title
     from public.training_sessions ts join public.training_participants tp on tp.training_session_id=ts.id
     where tp.player_id=p_player_id and ts.status='PLANNED' and ts.session_date>=current_date
       and (p_team_season_id is null or ts.team_season_id=p_team_season_id)
       and (p_from is null or ts.session_date>=p_from)
       and (p_to is null or ts.session_date<=p_to)
     order by ts.session_date,ts.id limit 8
   ) x;
 end if;
 return jsonb_build_object('allowed',true,'seasons',v_seasons,'competition',v_games,
   'training',v_training_summary,'recent_games',v_recent,'upcoming',v_upcoming);
end
$function$;

CREATE OR REPLACE FUNCTION iq_private.training_staff_feedback_v93(sid uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
 if auth.uid() is null or not public.iq_account_is_active() or not public.iq_v4_can_manage_training(sid) then raise exception 'TRAINING_DENIED' using errcode='42501'; end if;
 if iq_private.commercial_team_gate_v95('TRAINING_READ',sid) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
 select coalesce(jsonb_agg(jsonb_build_object('participant_id',p.id,'scores',c.scores,'requested',c.requested,'self_scores',f.scores,'self_notes',f.notes,'submitted_at',f.submitted_at)),'[]'::jsonb) into result
 from public.training_participants p join iq_private.training_coach_feedback_v93 c on c.participant_id=p.id
 left join iq_private.training_self_feedback_v93 f on f.participant_id=p.id where p.team_season_id=sid;
 return result;
end $function$;

CREATE OR REPLACE FUNCTION iq_private.training_coach_save_v93(pid uuid, scores jsonb, request_new boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid uuid;
begin
 if auth.uid() is null or not public.iq_account_is_active() then raise exception 'AUTH_REQUIRED' using errcode='42501'; end if;
 select p.team_season_id into sid from public.training_participants p join public.training_sessions s on s.id=p.training_session_id where p.id=pid and s.status not in ('ARCHIVED','CANCELLED');
 if sid is null or not public.iq_v4_can_manage_training(sid) then raise exception 'TRAINING_DENIED' using errcode='42501'; end if;
 if iq_private.commercial_team_gate_v95('TRAINING_EDIT',sid) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
 if not iq_private.training_scores_valid_v93(scores,array['PHYSICAL','STRATEGIC','COGNITIVE','SKILLS']) then raise exception 'TRAINING_SCORE_INVALID'; end if;
 if scores='{}'::jsonb and not request_new and not exists(select 1 from iq_private.training_coach_feedback_v93 f where f.participant_id=pid) then return; end if;
 insert into iq_private.training_coach_feedback_v93 as f(participant_id,scores,requested) values(pid,scores,request_new)
 on conflict(participant_id) do update set scores=excluded.scores,requested=f.requested or excluded.requested,updated_at=now();
end $function$;

CREATE OR REPLACE FUNCTION iq_private.training_self_owner_v93(pid uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select auth.uid() is not null and public.iq_account_is_active() and exists(
 select 1 from public.training_participants p where p.id=pid and iq_private.commercial_player_gate_v95('PLAYER_HOME',p.player_id,p.team_season_id) and (iq_private.player_journey_is_self(p.player_id) or iq_private.iq_v14_player_submission_is_self(p.player_id,p.team_season_id) or exists(select 1 from public.player360_subject_relationships r where r.player_id=p.player_id and r.user_id=auth.uid() and r.relationship_type='SELF' and r.status='ACTIVE' and r.valid_from<=now() and (r.valid_until is null or r.valid_until>now()))))
$function$;

CREATE OR REPLACE FUNCTION public.iq_v8_family_player_passport(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_profile_gate jsonb;
  v_history_gate jsonb;
  v_stats_gate jsonb;
  v_timeline_gate jsonb;
  v_player jsonb;
  v_career jsonb:='[]'::jsonb;
  v_recent_games jsonb:='[]'::jsonb;
  v_timeline jsonb:='[]'::jsonb;
  v_totals jsonb:='{}'::jsonb;
  v_internal_preview boolean:=false;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'ACCOUNT_ACTIVE_AUTH_REQUIRED' using errcode='42501';
  end if;
  if not iq_private.family_can_view_player(auth.uid(),p_player_id) then
    raise exception 'FAMILY_PLAYER_ACCESS_DENIED' using errcode='42501';
  end if;
  v_internal_preview:=public.iq_v3_is_global_superadmin();

 if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,null) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
  v_profile_gate:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'PLAYER_PROFILE',1);
  v_history_gate:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'GAME_HISTORY',1);
  v_stats_gate:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_STATS',1);
  v_timeline_gate:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_TIMELINE',1);

  if not v_internal_preview and not coalesce((v_profile_gate->>'allowed')::boolean,false) then
    raise exception 'FAMILY_PRODUCT_PLAYER_PROFILE_REQUIRED' using errcode='42501';
  end if;

  select jsonb_build_object(
    'id',p.id,'first_name',p.first_name,'last_name',p.last_name,
    'photo_url',p.photo_url,'primary_position',p.primary_position,
    'secondary_positions',coalesce(to_jsonb(p.secondary_positions),'[]'::jsonb),
    'dominant_hand',p.dominant_hand,'height_cm',p.height_cm
  ) into v_player
  from public.players p where p.id=p_player_id;
  if v_player is null then raise exception 'FAMILY_PLAYER_NOT_FOUND'; end if;

  if v_internal_preview or coalesce((v_history_gate->>'allowed')::boolean,false) then
    select coalesce(jsonb_agg(jsonb_build_object(
      'team_season_id',rm.team_season_id,'team_id',ts.team_id,
      'team_name',t.name,'club_name',c.name,'season_name',s.name,
      'season_start',s.start_date,'season_end',s.end_date,
      'membership_status',rm.status,'jersey',rm.jersey,
      'primary_position',rm.primary_position,
      'stints',coalesce(st.stints,'[]'::jsonb),
      'games',coalesce(gs.games,0),'minutes',coalesce(gs.minutes,0),
      'points',coalesce(gs.points,0),'rebounds',coalesce(gs.rebounds,0),
      'assists',coalesce(gs.assists,0),'steals',coalesce(gs.steals,0),
      'blocks',coalesce(gs.blocks,0),'turnovers',coalesce(gs.turnovers,0),
      'fg2_made',coalesce(gs.fg2_made,0),'fg2_attempted',coalesce(gs.fg2_attempted,0),
      'fg3_made',coalesce(gs.fg3_made,0),'fg3_attempted',coalesce(gs.fg3_attempted,0),
      'ft_made',coalesce(gs.ft_made,0),'ft_attempted',coalesce(gs.ft_attempted,0),
      'training_sessions',coalesce(tr.sessions,0),'training_minutes',coalesce(tr.minutes,0),
      'technification_sessions',coalesce(ed.sessions,0),'technification_minutes',coalesce(ed.minutes,0)
    ) order by coalesce(s.end_date,s.start_date) desc),'[]'::jsonb)
    into v_career
    from public.roster_memberships rm
    join public.team_seasons ts on ts.id=rm.team_season_id
    join public.teams t on t.id=ts.team_id
    left join public.clubs c on c.id=t.club_id
    join public.seasons s on s.id=ts.season_id
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'valid_from',rs.valid_from,'valid_until',rs.valid_until,'source',rs.source
      ) order by rs.valid_from) as stints
      from public.roster_membership_stints rs
      where rs.roster_membership_id=rm.id
    ) st on true
    left join lateral (
      select count(*)::integer games,
        coalesce(sum(pgs.minutes),0)::integer minutes,
        coalesce(sum(pgs.points),0)::integer points,
        coalesce(sum(coalesce(pgs.off_reb,pgs.rebounds_offensive,0)+coalesce(pgs.def_reb,pgs.rebounds_defensive,0)),0)::integer rebounds,
        coalesce(sum(pgs.assists),0)::integer assists,
        coalesce(sum(pgs.steals),0)::integer steals,
        coalesce(sum(coalesce(pgs.blocks,pgs.blocks_made,0)),0)::integer blocks,
        coalesce(sum(pgs.turnovers),0)::integer turnovers,
        coalesce(sum(pgs.fg2_made),0)::integer fg2_made,
        coalesce(sum(pgs.fg2_attempted),0)::integer fg2_attempted,
        coalesce(sum(pgs.fg3_made),0)::integer fg3_made,
        coalesce(sum(pgs.fg3_attempted),0)::integer fg3_attempted,
        coalesce(sum(pgs.ft_made),0)::integer ft_made,
        coalesce(sum(pgs.ft_attempted),0)::integer ft_attempted
      from public.player_game_stats pgs
      join public.games g on g.id=pgs.game_id
      where pgs.player_id=p_player_id and g.team_season_id=rm.team_season_id
    ) gs on true
    left join lateral (
      select count(*)::integer sessions,
             coalesce(sum(tp.participated_minutes),0)::integer minutes
      from public.training_participants tp
      where tp.player_id=p_player_id and tp.team_season_id=rm.team_season_id
        and upper(coalesce(tp.attendance_status,'')) in ('PRESENT','PARTIAL')
        and coalesce(tp.participated_minutes,0)>0
    ) tr on true
    left join lateral (
      select count(*)::integer sessions,
             coalesce(sum(ed.duration_minutes),0)::integer minutes
      from public.external_development_sessions ed
      where ed.player_id=p_player_id and ed.team_season_id=rm.team_season_id
    ) ed on true
    where rm.player_id=p_player_id;
  end if;

  if v_internal_preview or coalesce((v_stats_gate->>'allowed')::boolean,false) then
    select jsonb_build_object(
      'games',count(*)::integer,
      'minutes',coalesce(sum(pgs.minutes),0)::integer,
      'points',coalesce(sum(pgs.points),0)::integer,
      'rebounds',coalesce(sum(coalesce(pgs.off_reb,pgs.rebounds_offensive,0)+coalesce(pgs.def_reb,pgs.rebounds_defensive,0)),0)::integer,
      'assists',coalesce(sum(pgs.assists),0)::integer,
      'steals',coalesce(sum(pgs.steals),0)::integer,
      'blocks',coalesce(sum(coalesce(pgs.blocks,pgs.blocks_made,0)),0)::integer,
      'turnovers',coalesce(sum(pgs.turnovers),0)::integer,
      'fg2_made',coalesce(sum(pgs.fg2_made),0)::integer,
      'fg2_attempted',coalesce(sum(pgs.fg2_attempted),0)::integer,
      'fg3_made',coalesce(sum(pgs.fg3_made),0)::integer,
      'fg3_attempted',coalesce(sum(pgs.fg3_attempted),0)::integer,
      'ft_made',coalesce(sum(pgs.ft_made),0)::integer,
      'ft_attempted',coalesce(sum(pgs.ft_attempted),0)::integer
    ) into v_totals
    from public.player_game_stats pgs where pgs.player_id=p_player_id;
  end if;

  if v_internal_preview or (
    coalesce((v_history_gate->>'allowed')::boolean,false)
    and coalesce((v_stats_gate->>'allowed')::boolean,false)
  ) then
    select coalesce(jsonb_agg(x.item order by x.game_date desc),'[]'::jsonb)
    into v_recent_games
    from (
      select coalesce(g.game_date,g.date) game_date,jsonb_build_object(
        'game_id',g.id,'team_season_id',g.team_season_id,
        'date',coalesce(g.game_date,g.date),'team_name',t.name,
        'opponent',g.opponent,'competition',g.competition,
        'team_score',coalesce(g.team_score,g.our_score),
        'opponent_score',coalesce(g.opponent_score,g.opp_score),
        'minutes',coalesce(pgs.minutes,0),'points',coalesce(pgs.points,0),
        'rebounds',coalesce(pgs.off_reb,pgs.rebounds_offensive,0)+coalesce(pgs.def_reb,pgs.rebounds_defensive,0),
        'assists',coalesce(pgs.assists,0),'steals',coalesce(pgs.steals,0),
        'blocks',coalesce(pgs.blocks,pgs.blocks_made,0),'turnovers',coalesce(pgs.turnovers,0),
        'fg3_made',coalesce(pgs.fg3_made,0),'fg3_attempted',coalesce(pgs.fg3_attempted,0)
      ) item
      from public.player_game_stats pgs
      join public.games g on g.id=pgs.game_id
      left join public.teams t on t.id=g.team_id
      where pgs.player_id=p_player_id
      order by coalesce(g.game_date,g.date) desc nulls last,g.created_at desc
      limit 12
    ) x;
  end if;

  if v_internal_preview or coalesce((v_timeline_gate->>'allowed')::boolean,false) then
    select coalesce(jsonb_agg(x.item order by x.event_date desc,x.sort_order),'[]'::jsonb)
    into v_timeline
    from (
      select * from (
        select coalesce(g.game_date,g.date) event_date,1 sort_order,jsonb_build_object(
          'type','GAME','date',coalesce(g.game_date,g.date),'team_season_id',g.team_season_id,
          'title',concat('vs ',coalesce(g.opponent,'Rival')),
          'detail',jsonb_build_object('points',coalesce(pgs.points,0),'minutes',coalesce(pgs.minutes,0))
        ) item
        from public.player_game_stats pgs join public.games g on g.id=pgs.game_id
        where pgs.player_id=p_player_id
        union all
        select ts.session_date,2,jsonb_build_object(
          'type','TRAINING','date',ts.session_date,'team_season_id',tp.team_season_id,
          'title',coalesce(ts.title,'Entrenamiento'),
          'detail',jsonb_build_object('minutes',coalesce(tp.participated_minutes,0),'attendance',tp.attendance_status)
        )
        from public.training_participants tp
        join public.training_sessions ts on ts.id=tp.training_session_id
        where tp.player_id=p_player_id
        and upper(coalesce(tp.attendance_status,'')) in ('PRESENT','PARTIAL')
        and coalesce(tp.participated_minutes,0)>0
        union all
        select ed.activity_date,3,jsonb_build_object(
          'type','TECHNIFICATION','date',ed.activity_date,'team_season_id',ed.team_season_id,
          'title',coalesce(ed.title,'Tecnificacion'),
          'detail',jsonb_build_object('minutes',coalesce(ed.duration_minutes,0),'provider',ed.provider_name)
        )
        from public.external_development_sessions ed where ed.player_id=p_player_id
      ) u order by event_date desc nulls last,sort_order limit 30
    ) x;
  end if;

  return jsonb_build_object(
    'player',v_player,
    'career',v_career,
    'career_totals',v_totals,
    'recent_games',v_recent_games,
    'timeline',v_timeline,
    'internal_preview',v_internal_preview,
    'section_access',jsonb_build_object(
      'player_profile',v_internal_preview or coalesce((v_profile_gate->>'allowed')::boolean,false),
      'game_history',v_internal_preview or coalesce((v_history_gate->>'allowed')::boolean,false),
      'basic_stats',v_internal_preview or coalesce((v_stats_gate->>'allowed')::boolean,false),
      'basic_timeline',v_internal_preview or coalesce((v_timeline_gate->>'allowed')::boolean,false)
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.iq_v70_family_passport_brief(p_player_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_profile jsonb;
 v_history jsonb;
 v_advanced jsonb;
 v_timeline jsonb;
 v_has_history boolean;
 v_has_advanced boolean;
 v_category text;
 v_season_name text;
 v_team_name text;
 v_recorded bigint:=0;
 v_accredited bigint:=0;
 v_sessions integer:=0;
 v_pending_sessions integer:=0;
 v_pending_kind integer:=0;
 v_unknown_minutes integer:=0;
 v_rated integer:=0;
 v_documented integer:=0;
 v_unverified integer:=0;
 v_legacy_attributes integer:=0;
 v_legacy_records integer:=0;
begin
 if auth.uid() is null or not public.iq_account_is_active()
    or not iq_private.family_can_view_player(auth.uid(),p_player_id) then
   raise exception 'FAMILY_PLAYER_ACCESS_DENIED' using errcode='42501';
 end if;
 if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,null) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
 v_profile:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'PLAYER_PROFILE',1);
 if not public.iq_v3_is_global_superadmin()
   and not coalesce((v_profile->>'allowed')::boolean,false) then
   raise exception 'FAMILY_PROFILE_NOT_INCLUDED' using errcode='42501';
 end if;
 v_history:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'GAME_HISTORY',1);
 v_timeline:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'BASIC_TIMELINE',1);
 v_advanced:=public.iq_saas_entitlement_check('PLAYER',p_player_id,null,'PLAYER_PASSPORT',1);
 v_has_history:=public.iq_v3_is_global_superadmin() or coalesce((v_history->>'allowed')::boolean,false)
   or coalesce((v_timeline->>'allowed')::boolean,false);
 v_has_advanced:=public.iq_v3_is_global_superadmin() or coalesce((v_advanced->>'allowed')::boolean,false);

 select t.category,t.name,sc.name
 into v_category,v_team_name,v_season_name
 from public.roster_memberships rm
 join public.team_seasons ts on ts.id=rm.team_season_id
 join public.teams t on t.id=ts.team_id
 join public.season_catalog sc on sc.id=ts.season_id
 where rm.player_id=p_player_id
 order by
  (upper(coalesce(rm.status,'ACTIVE'))='ACTIVE') desc,
  sc.end_date desc nulls last,
  sc.start_date desc nulls last,rm.id
 limit 1;

 if v_has_history then
   select count(*) filter(where ts.session_date<=current_date
       and tp.attendance_status in ('PRESENT','PARTIAL'))::integer,
     coalesce(sum(case when tp.attendance_status in ('PRESENT','PARTIAL')
       and ts.session_date <= current_date and tp.participated_minutes is not null
       then greatest(0,least(tp.participated_minutes,coalesce(ts.duration_minutes,0)))
       else 0 end),0)::bigint,
     coalesce(sum(case when ts.status='COMPLETED'
       and tp.attendance_status in ('PRESENT','PARTIAL') and ts.session_date<=current_date
       and tp.participated_minutes is not null
       then greatest(0,least(tp.participated_minutes,coalesce(ts.duration_minutes,0)))
       else 0 end),0)::bigint,
     count(*) filter(where ts.status<>'COMPLETED'
        and ts.session_date<=current_date
        and tp.attendance_status in ('PRESENT','PARTIAL')
        and coalesce(tp.participated_minutes,0)>0)::integer,
     count(*) filter(where ts.session_date<=current_date
        and tp.attendance_status in ('PRESENT','PARTIAL')
        and coalesce(ts.metadata->>'session_kind_review','NOT_REVIEWED')
        in ('PENDING','NOT_REVIEWED'))::integer,
     count(*) filter(where tp.attendance_status in ('PRESENT','PARTIAL')
       and ts.session_date<=current_date and tp.participated_minutes is null)::integer
   into v_sessions,v_recorded,v_accredited,v_pending_sessions,v_pending_kind,v_unknown_minutes
   from public.training_participants tp
   join public.training_sessions ts on ts.id=tp.training_session_id
   where tp.player_id=p_player_id;
 end if;

 if v_has_advanced then
   with ranked as (
     select distinct on (upper(s.metric_code))
       s.metric_code,s.evidence_count,s.metadata,
       e.evaluation_date,e.created_at
     from public.player_evaluation_scores s
     join public.player_evaluations e on e.id=s.evaluation_id
     where e.player_id=p_player_id
       and upper(coalesce(e.status,''))<>'ARCHIVED'
       and s.score is not null
       and e.share_with_player is true
       and coalesce(e.is_private,false)=false
       and iq_private.iq_v4_score_is_player_passport(s.metric_code)
     order by upper(s.metric_code),e.evaluation_date desc,e.created_at desc,s.id desc
   )
   select count(*)::integer,
       count(*) filter(where coalesce(ranked.evidence_count,0)>=r.minimum_observations
         and upper(coalesce(ranked.metadata->>'difficulty_tier','')) in ('D1','D2','D3','D4','D5')
         and ranked.metadata->>'protocol_version'='IQB-RUBRIC-1.0'
         and ranked.metadata->>'minimum_evidence_met'='true')::integer
   into v_rated,v_documented
   from ranked
   join iq_private.iq_passport_attribute_rules_v68 r
     on r.metric_code=upper(ranked.metric_code);
   v_unverified:=greatest(0,v_rated-v_documented);
   -- Preserve knowledge that the player has older shared assessments
   -- without silently converting pre-catalogue metrics to a V68 rubric.
   select count(distinct upper(s.metric_code))::integer,
          count(*)::integer
     into v_legacy_attributes,v_legacy_records
   from public.player_evaluation_scores s
   join public.player_evaluations e on e.id=s.evaluation_id
   where e.player_id=p_player_id
     and upper(coalesce(e.status,''))<>'ARCHIVED'
     and e.share_with_player is true
     and coalesce(e.is_private,false)=false
     and s.score is not null
     and not exists(select 1
       from iq_private.iq_passport_attribute_rules_v68 r
       where r.metric_code=upper(s.metric_code));
 end if;

 return jsonb_build_object(
   'player_id',p_player_id,
   'category',v_category,'team_name',v_team_name,'season_name',v_season_name,
   'training_access',v_has_history,
   'training',case when v_has_history then jsonb_build_object(
     'sessions',v_sessions,'recorded_minutes',v_recorded,
     'accredited_minutes',v_accredited,
     'pending_minutes',greatest(0,v_recorded-v_accredited),
     'pending_sessions',v_pending_sessions,'classification_to_review',v_pending_kind,
     'without_minutes',v_unknown_minutes) else null end,
   'evaluation_access',v_has_advanced,
   'evaluation_quality',case when v_has_advanced then jsonb_build_object(
     'attributes_rated',v_rated,'with_documented_observations',v_documented,
     'pending_documentation',v_unverified,
     'legacy_attributes',v_legacy_attributes,
     'legacy_score_records',v_legacy_records,
     'scientific_calibration','PENDING'
   ) else null end,
   'source','IQB_FAMILY_RBAC_ENTITLEMENTS_V70'
 );
end
$function$;

CREATE OR REPLACE FUNCTION public.iq_v8_family_player360_snapshot(p_player_id uuid, p_team_season_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_team_season_id uuid:=p_team_season_id;
  v_gate jsonb;
  v_internal_preview boolean:=false;
  v_objective jsonb;
  v_evaluations jsonb:='[]'::jsonb;
  v_recent jsonb:='[]'::jsonb;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'ACCOUNT_ACTIVE_AUTH_REQUIRED' using errcode='42501';
  end if;
  if not iq_private.family_can_view_player(auth.uid(),p_player_id) then
    raise exception 'FAMILY_PLAYER_ACCESS_DENIED' using errcode='42501';
  end if;
  v_internal_preview:=public.iq_v3_is_global_superadmin();

  if v_team_season_id is null then
    select rm.team_season_id into v_team_season_id
    from public.roster_memberships rm
    join public.team_seasons ts on ts.id=rm.team_season_id
    join public.seasons s on s.id=ts.season_id
    where rm.player_id=p_player_id
    order by coalesce(s.end_date,s.start_date) desc,rm.updated_at desc
    limit 1;
  end if;
  if v_team_season_id is null then
    return jsonb_build_object('allowed',true,'reason_code','PLAYER360_NO_SEASON_DATA','player_id',p_player_id);
  end if;

  if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,v_team_season_id) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
  v_gate:=public.iq_saas_entitlement_check('PLAYER',p_player_id,v_team_season_id,'PLAYER360',1);
  if not v_internal_preview and not coalesce((v_gate->>'allowed')::boolean,false) then
    return jsonb_build_object(
      'allowed',false,'reason_code',coalesce(v_gate->>'reason_code','PLAYER360_NOT_INCLUDED'),
      'player_id',p_player_id,'team_season_id',v_team_season_id
    );
  end if;

  if not exists (
    select 1 from public.roster_memberships rm
    where rm.player_id=p_player_id and rm.team_season_id=v_team_season_id
  ) then raise exception 'FAMILY_PLAYER360_SCOPE_INVALID' using errcode='42501'; end if;

  if v_internal_preview or coalesce((public.iq_saas_entitlement_check(
    'PLAYER',p_player_id,v_team_season_id,'PLAYER_GOALS',1
  )->>'allowed')::boolean,false) then
    select jsonb_build_object(
      'id',op.id,'title',op.title,'rationale',op.rationale,
      'effective_date',op.effective_date,'target_date',op.target_date,
      'targets',coalesce(tg.targets,'[]'::jsonb)
    ) into v_objective
    from public.player_objective_profiles op
    left join lateral (
      select jsonb_agg(jsonb_build_object(
        'metric_code',ot.metric_code,'domain_code',ot.domain_code,
        'metric_name',ot.metric_name,'target_score',ot.target_score,
        'priority_weight',ot.priority_weight,'higher_is_better',ot.higher_is_better
      ) order by ot.priority_weight desc nulls last,ot.metric_name) targets
      from public.player_objective_targets ot where ot.profile_id=op.id
    ) tg on true
    where op.player_id=p_player_id and op.team_season_id=v_team_season_id
      and op.status='ACTIVE'
    order by op.effective_date desc,op.created_at desc limit 1;
  end if;

  select coalesce(jsonb_agg(x.item order by x.evaluation_date desc),'[]'::jsonb)
    into v_evaluations
  from (
    select e.evaluation_date,jsonb_build_object(
      'id',e.id,'date',e.evaluation_date,'title',e.title,
      'summary',e.summary,'strengths',e.strengths,
      'development_priorities',e.development_priorities,
      'evaluation_type',e.evaluation_type
    ) item
    from public.player_evaluations e
    where e.player_id=p_player_id and e.team_season_id=v_team_season_id
      and e.status='CURRENT' and not e.is_private and e.share_with_player
    order by e.evaluation_date desc,e.created_at desc limit 5
  ) x;

  select coalesce(jsonb_agg(x.item order by x.game_date desc),'[]'::jsonb)
    into v_recent
  from (
    select coalesce(g.game_date,g.date) game_date,jsonb_build_object(
      'date',coalesce(g.game_date,g.date),'game_id',g.id,'opponent',g.opponent,
      'minutes',coalesce(pgs.minutes,0),'points',coalesce(pgs.points,0),
      'rebounds',coalesce(pgs.off_reb,pgs.rebounds_offensive,0)+coalesce(pgs.def_reb,pgs.rebounds_defensive,0),
      'assists',coalesce(pgs.assists,0),'steals',coalesce(pgs.steals,0),
      'turnovers',coalesce(pgs.turnovers,0),
      'fg3_made',coalesce(pgs.fg3_made,0),'fg3_attempted',coalesce(pgs.fg3_attempted,0)
    ) item
    from public.player_game_stats pgs
    join public.games g on g.id=pgs.game_id
    where pgs.player_id=p_player_id
    order by coalesce(g.game_date,g.date) desc nulls last,g.created_at desc
    limit 10
  ) x;

  return jsonb_build_object(
    'allowed',true,'reason_code',case when v_internal_preview then 'INTERNAL_PREVIEW' else 'ENTITLED' end,
    'player_id',p_player_id,'team_season_id',v_team_season_id,
    'objective',v_objective,'shared_evaluations',v_evaluations,
    'recent_games',v_recent,
    'access',jsonb_build_object(
      'player360',true,
      'family_insights',v_internal_preview or coalesce((public.iq_saas_entitlement_check(
        'PLAYER',p_player_id,v_team_season_id,'FAMILY_INSIGHTS',1
      )->>'allowed')::boolean,false),
      'development_plan',v_internal_preview or coalesce((public.iq_saas_entitlement_check(
        'PLAYER',p_player_id,v_team_season_id,'DEVELOPMENT_PLAN',1
      )->>'allowed')::boolean,false)
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.iq_v10_family_development_context(p_player_id uuid, p_team_season_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_team_season_id uuid:=p_team_season_id;
  v_internal_preview boolean:=false;
  v_gate jsonb;
  v_objective jsonb;
  v_training jsonb:='[]'::jsonb;
  v_external jsonb:='[]'::jsonb;
  v_games jsonb:='[]'::jsonb;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'ACCOUNT_ACTIVE_AUTH_REQUIRED' using errcode='42501';
  end if;
  if not iq_private.family_can_view_player(auth.uid(),p_player_id) then
    raise exception 'FAMILY_PLAYER_ACCESS_DENIED' using errcode='42501';
  end if;
  v_internal_preview:=public.iq_v3_is_global_superadmin();

  if v_team_season_id is null then
    select rm.team_season_id into v_team_season_id
    from public.roster_memberships rm
    join public.team_seasons ts on ts.id=rm.team_season_id
    join public.seasons s on s.id=ts.season_id
    where rm.player_id=p_player_id
    order by coalesce(s.end_date,s.start_date) desc,rm.updated_at desc
    limit 1;
  end if;

  if v_team_season_id is null then
    return jsonb_build_object(
      'allowed',false,'reason_code','DEVELOPMENT_NO_SEASON_DATA',
      'player_id',p_player_id,'team_season_id',null,
      'objective',null,'recent_training','[]'::jsonb,
      'recent_external_development','[]'::jsonb,'recent_games','[]'::jsonb
    );
  end if;

  if not exists (
    select 1 from public.roster_memberships rm
    where rm.player_id=p_player_id and rm.team_season_id=v_team_season_id
  ) then
    raise exception 'FAMILY_DEVELOPMENT_SCOPE_INVALID' using errcode='42501';
  end if;

  if iq_private.commercial_player_gate_v95('FAMILY_HOME',p_player_id,v_team_season_id) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501'; end if;
  v_gate:=public.iq_saas_entitlement_check(
    'PLAYER',p_player_id,v_team_season_id,'DEVELOPMENT_PLAN',1
  );
  if not v_internal_preview and not coalesce((v_gate->>'allowed')::boolean,false) then
    return jsonb_build_object(
      'allowed',false,'reason_code',coalesce(v_gate->>'reason_code','DEVELOPMENT_PLAN_NOT_INCLUDED'),
      'player_id',p_player_id,'team_season_id',v_team_season_id
    );
  end if;

  select jsonb_build_object(
    'id',op.id,'title',op.title,'effective_date',op.effective_date,
    'target_date',op.target_date,
    'targets',coalesce(tg.targets,'[]'::jsonb)
  ) into v_objective
  from public.player_objective_profiles op
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'metric_code',ot.metric_code,'domain_code',ot.domain_code,
      'metric_name',ot.metric_name,'target_score',ot.target_score,
      'priority_weight',ot.priority_weight,'higher_is_better',ot.higher_is_better
    ) order by ot.priority_weight desc,ot.metric_name) targets
    from public.player_objective_targets ot
    where ot.profile_id=op.id
  ) tg on true
  where op.player_id=p_player_id
    and op.team_season_id=v_team_season_id
    and op.status='ACTIVE'
  order by op.effective_date desc,op.created_at desc
  limit 1;

  select coalesce(jsonb_agg(x.item order by x.session_date desc),'[]'::jsonb)
    into v_training
  from (
    select ts.session_date,jsonb_build_object(
      'session_id',ts.id,'date',ts.session_date,'title',ts.title,
      'objective',ts.objective,'duration_minutes',ts.duration_minutes,
      'attendance_status',tp.attendance_status,
      'participated_minutes',tp.participated_minutes
    ) item
    from public.training_sessions ts
    join public.training_participants tp
      on tp.training_session_id=ts.id and tp.team_season_id=ts.team_season_id
    where ts.team_season_id=v_team_season_id
      and tp.player_id=p_player_id
        and upper(coalesce(tp.attendance_status,'')) in ('PRESENT','PARTIAL')
        and coalesce(tp.participated_minutes,0)>0
      and ts.status<>'ARCHIVED'
      and ts.session_date<=current_date
    order by ts.session_date desc,ts.created_at desc
    limit 8
  ) x;

  select coalesce(jsonb_agg(x.item order by x.activity_date desc),'[]'::jsonb)
    into v_external
  from (
    select ed.activity_date,jsonb_build_object(
      'session_id',ed.id,'date',ed.activity_date,'title',ed.title,
      'activity_code',ed.activity_code,'provider_type',ed.provider_type,
      'objective',ed.objective,'duration_minutes',ed.duration_minutes
    ) item
    from public.external_development_sessions ed
    where ed.team_season_id=v_team_season_id
      and ed.player_id=p_player_id
      and ed.activity_date<=current_date
    order by ed.activity_date desc,ed.created_at desc
    limit 8
  ) x;

  select coalesce(jsonb_agg(x.item order by x.game_date desc),'[]'::jsonb)
    into v_games
  from (
    select coalesce(g.game_date,g.date) game_date,jsonb_build_object(
      'game_id',g.id,'date',coalesce(g.game_date,g.date),'opponent',g.opponent,
      'minutes',coalesce(pgs.minutes,0),'points',coalesce(pgs.points,0),
      'rebounds',coalesce(pgs.off_reb,pgs.rebounds_offensive,0)+coalesce(pgs.def_reb,pgs.rebounds_defensive,0),
      'assists',coalesce(pgs.assists,0),'steals',coalesce(pgs.steals,0),
      'turnovers',coalesce(pgs.turnovers,0)
    ) item
    from public.player_game_stats pgs
    join public.games g on g.id=pgs.game_id
    where pgs.player_id=p_player_id
      and g.team_season_id=v_team_season_id
    order by coalesce(g.game_date,g.date) desc nulls last,g.created_at desc
    limit 5
  ) x;

  return jsonb_build_object(
    'allowed',true,
    'reason_code',case when v_internal_preview then 'INTERNAL_PREVIEW' else 'ENTITLED' end,
    'player_id',p_player_id,'team_season_id',v_team_season_id,
    'objective',v_objective,
    'recent_training',v_training,
    'recent_external_development',v_external,
    'recent_games',v_games,
    'privacy',jsonb_build_object(
      'excluded_fields',jsonb_build_array('rpe','internal_load','notes','provenance','metadata'),
      'excluded_modules',jsonb_build_array('nutrition','recovery','neuro_cognitive')
    )
  );
end;
$function$;
-- Additional exact-scope read guards. Do not enroll delegated capture users until separately covered.
CREATE OR REPLACE FUNCTION public.iq_v13_game_play_state_snapshot(p_game_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_game public.games%rowtype;
  v_history jsonb:='[]'::jsonb;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'ACCOUNT_ACTIVE_AUTH_REQUIRED' using errcode='42501';
  end if;
  select * into v_game from public.games where id=p_game_id;
  if v_game.id is null then raise exception 'GAME_NOT_FOUND'; end if;

  if not public.iq_v5_can_access_team(v_game.team_id)
     and not exists (
       select 1 from public.user_profiles up
       where up.id=auth.uid()
         and up.linked_player_id in (
           select pgs.player_id from public.player_game_stats pgs where pgs.game_id=v_game.id
         )
     ) then
    raise exception 'GAME_PLAY_STATE_VIEW_DENIED' using errcode='42501';
  end if;

  -- Preserve the existing linked-player exception only for that player's licensed row.
  if iq_private.commercial_game_gate_v95('GAME_READ',p_game_id) is not true
     and not exists(select 1 from public.user_profiles up join public.player_game_stats ps on ps.player_id=up.linked_player_id and ps.game_id=p_game_id where up.id=auth.uid() and iq_private.commercial_player_game_gate_v95(p_game_id,ps.player_id)) then
    raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'from_state',h.from_state,
    'to_state',h.to_state,
    'reason',h.reason,
    'created_at',h.created_at
  ) order by h.created_at desc),'[]'::jsonb)
  into v_history
  from public.game_play_state_transitions h where h.game_id=v_game.id;

  return jsonb_build_object(
    'game_id',v_game.id,
    'play_state',v_game.play_state,
    'edit_state',v_game.edit_state,
    'legacy_status',v_game.status,
    'changed_at',v_game.play_state_changed_at,
    'reason',v_game.play_state_reason,
    'history',v_history
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.iq_v61_game_capture_rebase_status(p_game_id uuid, p_base_revision bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid uuid := auth.uid();
  v_current bigint;
  v_play_state text;
  v_edit_state text;
  v_delta bigint;
  v_total bigint;
  v_owned bigint;
  v_can_rebase boolean;
begin
  if v_uid is null then
    raise exception 'AUTH_REQUIRED' using errcode='42501';
  end if;
  if p_game_id is null or p_base_revision is null or p_base_revision < 0 then
    raise exception 'GAME_AND_BASE_REVISION_REQUIRED' using errcode='22023';
  end if;
  if not iq_v21_private.can_access_snapshot(p_game_id) then
    raise exception 'GAME_CAPTURE_REBASE_STATUS_DENIED' using errcode='42501';
  end if;

  -- Enrolled users need a licensed capture operation as well as the existing lease/snapshot authority.
  if iq_private.commercial_game_gate_v95('GAME_LIVE',p_game_id) is not true then
    raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';
  end if;

  select coalesce(g.capture_revision,0), upper(coalesce(g.play_state,'')),
         upper(coalesce(g.edit_state,'OPEN'))
  into v_current,v_play_state,v_edit_state
  from public.games g
  where g.id=p_game_id;

  if not found then
    raise exception 'GAME_NOT_FOUND' using errcode='P0002';
  end if;

  if p_base_revision > v_current then
    return jsonb_build_object(
      'game_id',p_game_id,
      'base_revision',p_base_revision,
      'capture_revision',v_current,
      'applied_since_base',0,
      'owned_since_base',0,
      'can_rebase',false,
      'reason','BASE_AHEAD_OF_SERVER',
      'play_state',v_play_state,
      'edit_state',v_edit_state
    );
  end if;

  v_delta:=v_current-p_base_revision;

  select count(*),
         count(*) filter (where r.actor_user_id=v_uid)
  into v_total,v_owned
  from iq_v58_private.game_capture_receipts r
  where r.game_id=p_game_id
    and r.applied_revision>p_base_revision
    and r.applied_revision<=v_current;

  v_can_rebase :=
    v_edit_state='OPEN'
    and v_play_state in ('PREPARED','LIVE')
    and (
      v_delta=0
      or (v_total=v_delta and v_owned=v_total)
    );

  return jsonb_build_object(
    'game_id',p_game_id,
    'base_revision',p_base_revision,
    'capture_revision',v_current,
    'applied_since_base',v_total,
    'owned_since_base',v_owned,
    'can_rebase',v_can_rebase,
    'reason',case
      when v_edit_state<>'OPEN' then 'GAME_LOCKED'
      when v_play_state not in ('PREPARED','LIVE') then 'GAME_NOT_LIVE'
      when v_delta=0 then 'NO_REMOTE_ADVANCE'
      when v_total<>v_delta then 'REVISION_HISTORY_INCOMPLETE'
      when v_owned<>v_total then 'OTHER_ACTOR_ADVANCED'
      else 'SAME_ACTOR_CONTINUITY'
    end,
    'play_state',v_play_state,
    'edit_state',v_edit_state
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.iq_v57_resolve_training_players(p_team_season_id uuid, p_player_ids uuid[])
 RETURNS TABLE(player_id uuid, first_name text, last_name text, photo_url text, jersey integer, primary_position text, team_id uuid, team_name text, is_current_roster boolean, is_current_team boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_team_id uuid;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'AUTH_REQUIRED';
  end if;
  if not public.iq_v4_can_manage_training(p_team_season_id) then
    raise exception 'TRAINING_MANAGE_DENIED';
  end if;

  if iq_private.commercial_team_gate_v95('TRAINING_EDIT',p_team_season_id) is not true then
    raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';
  end if;

  select ts.team_id into v_team_id
  from public.team_seasons ts
  where ts.id=p_team_season_id;

  return query
  with current_roster as (
    select distinct on (rm.player_id)
      rm.player_id,rm.jersey,rm.primary_position
    from public.roster_memberships rm
    where rm.team_season_id=p_team_season_id
    order by rm.player_id,rm.updated_at desc nulls last,rm.created_at desc nulls last
  )
  select
    p.id,
    p.first_name,
    p.last_name,
    p.photo_url,
    coalesce(cr.jersey,p.jersey),
    coalesce(nullif(cr.primary_position,''),p.primary_position),
    p.team_id,
    pt.name,
    (cr.player_id is not null),
    (
      cr.player_id is not null
      or p.team_id=v_team_id
      or exists (
        select 1
        from public.roster_memberships rm_hist
        join public.team_seasons ts_hist on ts_hist.id=rm_hist.team_season_id
        where rm_hist.player_id=p.id and ts_hist.team_id=v_team_id
      )
    )
  from public.players p
  left join current_roster cr on cr.player_id=p.id
  left join public.teams pt on pt.id=p.team_id
  where p.id=any(coalesce(p_player_ids,'{}'::uuid[]))
    and (
      public.iq_v57_can_select_training_player(p.id,p_team_season_id)
      or exists (
        select 1
        from public.training_participants tp
        join public.training_sessions s on s.id=tp.training_session_id
        where tp.player_id=p.id
          and s.team_season_id=p_team_season_id
      )
    );
end
$function$;
commit;
