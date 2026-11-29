-- V91 family dashboard: read-only period aggregation. Adds no tables and changes no sporting records.
-- The private definer is required to follow a verified child's history across teams, not to grant staff access.
-- Public wrapper is SECURITY INVOKER; both functions deny anonymous execution.
begin;
create function iq_private.family_dashboard_period_v91(
 p_player_id uuid, p_team_season_id uuid default null,
 p_from date default null, p_to date default null
) returns jsonb
language plpgsql stable security definer set search_path=''
as $function$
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
revoke all on function iq_private.family_dashboard_period_v91(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function iq_private.family_dashboard_period_v91(uuid,uuid,date,date) to authenticated;

create function public.iq_v91_family_dashboard_period(
 p_player_id uuid, p_team_season_id uuid default null,
 p_from date default null, p_to date default null
) returns jsonb
language sql stable security invoker set search_path=''
as $function$
 select iq_private.family_dashboard_period_v91(p_player_id,p_team_season_id,p_from,p_to);
$function$;
revoke all on function public.iq_v91_family_dashboard_period(uuid,uuid,date,date) from public,anon,authenticated;
grant execute on function public.iq_v91_family_dashboard_period(uuid,uuid,date,date) to authenticated;

-- Fail the migration atomically if the intended privilege boundary is not installed.
do $verify$
begin
 if has_function_privilege('anon','public.iq_v91_family_dashboard_period(uuid,uuid,date,date)','EXECUTE')
    or has_function_privilege('anon','iq_private.family_dashboard_period_v91(uuid,uuid,date,date)','EXECUTE')
    or not has_function_privilege('authenticated','public.iq_v91_family_dashboard_period(uuid,uuid,date,date)','EXECUTE')
    or not has_function_privilege('authenticated','iq_private.family_dashboard_period_v91(uuid,uuid,date,date)','EXECUTE') then
  raise exception 'FAMILY_DASHBOARD_GRANT_CHECK_FAILED';
 end if;
 -- No user identity or relationship supplied: even an invocation from SQL must fail.
 begin
  perform iq_private.family_dashboard_period_v91('00000000-0000-0000-0000-000000000000'::uuid,null,null,null);
  raise exception 'FAMILY_DASHBOARD_UNLINKED_CHECK_FAILED';
 exception when insufficient_privilege then null;
 end;
end
$verify$;

-- Existing linked identities are used only for transactional authorization checks.
-- No profiles, grants, subscriptions or sporting rows are changed.
do $authorized_smoke$
declare x record; snapshot jsonb; v_expected bigint;
begin
 for x in select distinct user_id,player_id from public.player360_subject_relationships
   where status='ACTIVE' and valid_from<=now() and (valid_until is null or valid_until>now())
     and relationship_type in ('SELF','GUARDIAN')
 loop
  perform set_config('request.jwt.claim.sub',x.user_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',x.user_id,'role','authenticated')::text,true);
  if public.iq_account_is_active() and coalesce((public.iq_saas_entitlement_check('PLAYER',x.player_id,null,'PLAYER_PROFILE',1)->>'allowed')::boolean,false) then
   snapshot:=public.iq_v91_family_dashboard_period(x.player_id,null,null,null);
   if snapshot->>'allowed' is distinct from 'true' then raise exception 'FAMILY_DASHBOARD_AUTHORIZED_CHECK_FAILED'; end if;
   if jsonb_typeof(snapshot->'competition')='object' and snapshot#>>'{competition,games}' is not null then
    select count(*) into v_expected from public.player_game_stats pgs join public.games g on g.id=pgs.game_id
     where pgs.player_id=x.player_id and upper(coalesce(g.play_state,''))='FINISHED' and pgs.minutes>0;
    if (snapshot#>>'{competition,games}')::bigint is distinct from v_expected then raise exception 'FAMILY_DASHBOARD_TOTAL_CHECK_FAILED'; end if;
   end if;
   begin
    perform public.iq_v91_family_dashboard_period(x.player_id,'00000000-0000-0000-0000-000000000000'::uuid,null,null);
    raise exception 'FAMILY_DASHBOARD_WRONG_SEASON_CHECK_FAILED';
   exception when insufficient_privilege then null;
   end;
   begin
    perform public.iq_v91_family_dashboard_period('00000000-0000-0000-0000-000000000000'::uuid,null,null,null);
    raise exception 'FAMILY_DASHBOARD_WRONG_PLAYER_CHECK_FAILED';
   exception when insufficient_privilege then null;
   end;
  end if;
 end loop;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
end
$authorized_smoke$;

commit;
