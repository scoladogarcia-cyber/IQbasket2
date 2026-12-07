begin;
set local lock_timeout='1000ms';set local statement_timeout='15000ms';
create temp table v95_blocks_before(table_name text primary key,n bigint,digest text) on commit drop;
create temp table v95_blocks_after(like v95_blocks_before including all) on commit drop;
insert into pg_temp.v95_blocks_before select 'games',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.games x) q;
insert into pg_temp.v95_blocks_before select 'player_game_stats',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.player_game_stats x) q;
insert into pg_temp.v95_blocks_before select 'game_events',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_events x) q;
insert into pg_temp.v95_blocks_before select 'play_by_play_events',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.play_by_play_events x) q;
insert into pg_temp.v95_blocks_before select 'game_period_scores',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_period_scores x) q;
insert into pg_temp.v95_blocks_before select 'game_boxscore_corrections',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_boxscore_corrections x) q;
insert into pg_temp.v95_blocks_before select 'game_capture_write_audit',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_capture_write_audit x) q;
insert into pg_temp.v95_blocks_before select 'training_sessions',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.training_sessions x) q;
insert into pg_temp.v95_blocks_before select 'training_participants',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.training_participants x) q;
do $guard$ begin
 if md5(pg_get_functiondef('iq_v21_private.save_capture(uuid,integer,integer,uuid[],jsonb,jsonb,jsonb)'::regprocedure))<>'573bec9a4e102eab217fd1e50e00f761' then raise exception 'RECEIVED_BLOCKS_BASELINE_CHANGED:save_capture';end if;
 if md5(pg_get_functiondef('public.iq_core_ux_save_boxscore_correction(uuid,jsonb,jsonb,text,text,jsonb)'::regprocedure))<>'9c08659f940ad153f7dd4e87e5af1d18' then raise exception 'RECEIVED_BLOCKS_BASELINE_CHANGED:iq_core_ux_save_boxscore_correction';end if;
 if md5(pg_get_functiondef('public.iq_v7_save_manual_boxscore(uuid,uuid[],jsonb)'::regprocedure))<>'56ea2a1d5a9687e5920e09b4b2a08796' then raise exception 'RECEIVED_BLOCKS_BASELINE_CHANGED:iq_v7_save_manual_boxscore';end if;
end;$guard$;

create function iq_private.received_blocks_for_write_v95(p_game uuid,p_player uuid,p_payload jsonb,p_missed bigint) returns integer
language plpgsql volatile security invoker set search_path=''
as $f$ declare old_received integer; old_missed bigint; received integer; raw_value text;begin
 -- This helper is called only inside the existing authorized write RPCs.
 select s.blocks_received,coalesce(s.fg2_attempted,0)::bigint-coalesce(s.fg2_made,0)+coalesce(s.fg3_attempted,0)::bigint-coalesce(s.fg3_made,0)
 into old_received,old_missed from public.player_game_stats s where s.game_id=p_game and s.player_id=p_player for update;
 raw_value:=nullif(coalesce(p_payload->>'blocks_received',p_payload->>'blocksReceived'),'');
 if raw_value is null then received:=coalesce(old_received,0);
 else
  if raw_value !~ '^[0-9]+$' then raise exception 'INVALID_RECEIVED_BLOCKS' using errcode='22023';end if;
  received:=raw_value::integer;
 end if;
 -- Preserve untouched historical anomalies. New or changed data must match
 -- recorded missed field goals, without inventing an additional attempt.
 if received>greatest(p_missed,0) and (old_received is distinct from received or old_missed is distinct from p_missed) then
  raise exception 'RECEIVED_BLOCK_REQUIRES_MISSED_FIELD_GOAL' using errcode='22023';
 end if;
 return received;
end;$f$;
revoke all on function iq_private.received_blocks_for_write_v95(uuid,uuid,jsonb,bigint) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION iq_v21_private.save_capture(p_game_id uuid, p_team_score integer DEFAULT NULL::integer, p_opponent_score integer DEFAULT NULL::integer, p_starter_ids uuid[] DEFAULT NULL::uuid[], p_stats jsonb DEFAULT NULL::jsonb, p_periods jsonb DEFAULT NULL::jsonb, p_events jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_game public.games%rowtype;
  v_item jsonb;
  v_player_id uuid;
  v_can_live boolean;
  v_can_quick boolean;
  v_can_boxscore boolean;
  v_stats_count integer:=0;
  v_periods_count integer:=0;
  v_events_count integer:=0;
  v_period_number integer;
  v_is_overtime boolean;
begin
  if auth.uid() is null or not public.iq_account_is_active() then
    raise exception 'ACCOUNT_NOT_ACTIVE' using errcode='42501';
  end if;

  select * into v_game from public.games where id=p_game_id;
  if v_game.id is null then raise exception 'GAME_NOT_FOUND'; end if;
  if upper(coalesce(v_game.edit_state,'OPEN'))<>'OPEN' then
    raise exception 'GAME_CAPTURE_GAME_LOCKED' using errcode='42501';
  end if;
  if exists (
    select 1 from public.team_seasons ts
    where ts.id=v_game.team_season_id
      and upper(coalesce(ts.data_status,'ACTIVE'))<>'ACTIVE'
  ) then
    raise exception 'GAME_CAPTURE_SEASON_FROZEN' using errcode='42501';
  end if;

  v_can_live:=iq_private.can_mutate_game(p_game_id)
    or iq_v21_private.has_capability(p_game_id,'RECORD_LIVE_GAME');
  v_can_quick:=iq_private.can_mutate_game(p_game_id)
    or iq_v21_private.has_capability(p_game_id,'RECORD_QUICK_GAME');
  v_can_boxscore:=iq_private.can_mutate_game(p_game_id)
    or iq_v21_private.has_capability(p_game_id,'EDIT_BOXSCORE');

  if not v_can_live and not v_can_quick and not v_can_boxscore then
    raise exception 'GAME_CAPTURE_WRITE_DENIED' using errcode='42501';
  end if;

  if (p_team_score is not null or p_opponent_score is not null or p_events is not null)
     and not (v_can_live or v_can_quick) then
    raise exception 'GAME_CAPTURE_SCORE_EVENT_PERMISSION_REQUIRED' using errcode='42501';
  end if;
  if p_periods is not null and not v_can_live then
    raise exception 'GAME_CAPTURE_LIVE_PERMISSION_REQUIRED' using errcode='42501';
  end if;
  if p_starter_ids is not null and not (v_can_live or v_can_boxscore) then
    raise exception 'GAME_CAPTURE_STARTERS_PERMISSION_REQUIRED' using errcode='42501';
  end if;

  if p_starter_ids is not null then
    if cardinality(p_starter_ids)>5 then
      raise exception 'GAME_CAPTURE_STARTERS_LIMIT_EXCEEDED';
    end if;
    foreach v_player_id in array p_starter_ids loop
      if not iq_v21_private.player_eligible(p_game_id,v_player_id) then
        raise exception 'GAME_CAPTURE_PLAYER_NOT_ELIGIBLE';
      end if;
    end loop;
  end if;

  update public.games
  set team_score=coalesce(p_team_score,team_score),
      opponent_score=coalesce(p_opponent_score,opponent_score),
      starter_ids=case when p_starter_ids is null then starter_ids else to_jsonb(p_starter_ids) end
  where id=p_game_id;

  if p_stats is not null then
    if jsonb_typeof(p_stats)<>'array' then
      raise exception 'GAME_CAPTURE_STATS_ARRAY_REQUIRED';
    end if;
    for v_item in select value from jsonb_array_elements(p_stats) loop
      v_player_id:=nullif(v_item->>'player_id','')::uuid;
      if v_player_id is null or not iq_v21_private.player_eligible(p_game_id,v_player_id) then
        raise exception 'GAME_CAPTURE_PLAYER_NOT_ELIGIBLE';
      end if;

      insert into public.player_game_stats(
        game_id,player_id,starter,minutes,points,
        fg2_made,fg2_attempted,fg3_made,fg3_attempted,
        ft_made,ft_attempted,off_reb,def_reb,assists,steals,
        blocks,blocks_made,blocks_received,turnovers,
        fouls_committed,fouls_drawn,plus_minus
      ) values (
        p_game_id,v_player_id,coalesce((v_item->>'starter')::boolean,false),
        greatest(coalesce((v_item->>'minutes')::integer,0),0),
        greatest(coalesce((v_item->>'points')::integer,0),0),
        greatest(coalesce((v_item->>'fg2_made')::integer,0),0),
        greatest(coalesce((v_item->>'fg2_attempted')::integer,0),0),
        greatest(coalesce((v_item->>'fg3_made')::integer,0),0),
        greatest(coalesce((v_item->>'fg3_attempted')::integer,0),0),
        greatest(coalesce((v_item->>'ft_made')::integer,0),0),
        greatest(coalesce((v_item->>'ft_attempted')::integer,0),0),
        greatest(coalesce((v_item->>'off_reb')::integer,0),0),
        greatest(coalesce((v_item->>'def_reb')::integer,0),0),
        greatest(coalesce((v_item->>'assists')::integer,0),0),
        greatest(coalesce((v_item->>'steals')::integer,0),0),
        greatest(coalesce((v_item->>'blocks')::integer,0),0),
        greatest(coalesce((v_item->>'blocks_made')::integer,0),0),
        iq_private.received_blocks_for_write_v95(p_game_id,v_player_id,v_item,greatest(coalesce((v_item->>'fg2_attempted')::integer,0),0)::bigint-greatest(coalesce((v_item->>'fg2_made')::integer,0),0)::bigint+greatest(coalesce((v_item->>'fg3_attempted')::integer,0),0)::bigint-greatest(coalesce((v_item->>'fg3_made')::integer,0),0)::bigint),
        greatest(coalesce((v_item->>'turnovers')::integer,0),0),
        greatest(coalesce((v_item->>'fouls_committed')::integer,0),0),
        greatest(coalesce((v_item->>'fouls_drawn')::integer,0),0),
        coalesce((v_item->>'plus_minus')::integer,0)
      )
      on conflict (game_id,player_id) do update set
        starter=excluded.starter,
        minutes=excluded.minutes,
        points=excluded.points,
        fg2_made=excluded.fg2_made,
        fg2_attempted=excluded.fg2_attempted,
        fg3_made=excluded.fg3_made,
        fg3_attempted=excluded.fg3_attempted,
        ft_made=excluded.ft_made,
        ft_attempted=excluded.ft_attempted,
        off_reb=excluded.off_reb,
        def_reb=excluded.def_reb,
        assists=excluded.assists,
        steals=excluded.steals,
        blocks=excluded.blocks,
        blocks_made=excluded.blocks_made,
        blocks_received=excluded.blocks_received,
        turnovers=excluded.turnovers,
        fouls_committed=excluded.fouls_committed,
        fouls_drawn=excluded.fouls_drawn,
        plus_minus=excluded.plus_minus;
      v_stats_count:=v_stats_count+1;
    end loop;
  end if;

  if p_periods is not null then
    if jsonb_typeof(p_periods)<>'array' then
      raise exception 'GAME_CAPTURE_PERIODS_ARRAY_REQUIRED';
    end if;
    delete from public.game_period_scores where game_id=p_game_id;
    for v_item in select value from jsonb_array_elements(p_periods) loop
      v_is_overtime:=coalesce((v_item->>'is_overtime')::boolean,false);
      v_period_number:=greatest(coalesce((v_item->>'period_number')::integer,1),1);
      if v_is_overtime and v_period_number<=v_game.periods_count then
        v_period_number:=v_game.periods_count+v_period_number;
      end if;
      insert into public.game_period_scores(
        game_id,period_type,period_number,team_score,opponent_score,is_overtime
      ) values (
        p_game_id,
        case when v_is_overtime then 'overtime' else coalesce(nullif(v_item->>'period_type',''),'quarter') end,
        v_period_number,
        greatest(coalesce((v_item->>'team_score')::integer,0),0),
        greatest(coalesce((v_item->>'opponent_score')::integer,0),0),
        v_is_overtime
      );
      v_periods_count:=v_periods_count+1;
    end loop;
    update public.games
    set periods=p_periods,
        has_overtime=exists(select 1 from public.game_period_scores ps where ps.game_id=p_game_id and ps.is_overtime),
        overtime_count=(select count(*) from public.game_period_scores ps where ps.game_id=p_game_id and ps.is_overtime)
    where id=p_game_id;
  end if;

  if p_events is not null then
    if jsonb_typeof(p_events)<>'array' then
      raise exception 'GAME_CAPTURE_EVENTS_ARRAY_REQUIRED';
    end if;
    delete from public.game_events where game_id=p_game_id;
    for v_item in select value from jsonb_array_elements(p_events) loop
      v_player_id:=nullif(v_item->>'player_id','')::uuid;
      if v_player_id is not null and not iq_v21_private.player_eligible(p_game_id,v_player_id) then
        raise exception 'GAME_CAPTURE_PLAYER_NOT_ELIGIBLE';
      end if;
      if nullif(trim(coalesce(v_item->>'action_type','')),'') is null then
        raise exception 'GAME_CAPTURE_ACTION_TYPE_REQUIRED';
      end if;
      insert into public.game_events(
        id,game_id,player_id,team_id,period,game_clock,action_type,
        points,made,coord_x,coord_y,created_by
      ) values (
        gen_random_uuid(),p_game_id,v_player_id,v_game.team_id,
        greatest(coalesce((v_item->>'period')::integer,1),1),
        coalesce(nullif(v_item->>'game_clock',''),'10:00'),
        trim(v_item->>'action_type'),
        greatest(coalesce((v_item->>'points')::integer,0),0),
        coalesce((v_item->>'made')::boolean,false),
        case when v_item ? 'coord_x' and v_item->>'coord_x'<>'' then (v_item->>'coord_x')::numeric else null end,
        case when v_item ? 'coord_y' and v_item->>'coord_y'<>'' then (v_item->>'coord_y')::numeric else null end,
        auth.uid()
      );
      v_events_count:=v_events_count+1;
    end loop;
  end if;

  insert into public.game_capture_write_audit(game_id,actor_user_id,stats_count,periods_count,events_count)
  values (p_game_id,auth.uid(),v_stats_count,v_periods_count,v_events_count);

  return iq_v21_private.snapshot(p_game_id);
end
$function$;

CREATE OR REPLACE FUNCTION public.iq_core_ux_save_boxscore_correction(p_game_id uuid, p_starter_ids jsonb, p_stats jsonb, p_reason text DEFAULT NULL::text, p_source_mode text DEFAULT 'PRIMARY_BOXSCORE'::text, p_discrepancies jsonb DEFAULT '[]'::jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_game public.games%rowtype;
  v_source_mode text := upper(trim(coalesce(p_source_mode,'PRIMARY_BOXSCORE')));
  v_event_count integer;
  v_total_points integer := 0;
  v_stat jsonb;
  v_player_id uuid;
  v_fg2m integer;
  v_fg2a integer;
  v_fg3m integer;
  v_fg3a integer;
  v_ftm integer;
  v_fta integer;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if not public.iq_core_ux_can_edit_boxscore(p_game_id) then
    raise exception 'BOXSCORE_EDIT_DENIED';
  end if;

  select * into v_game
  from public.games
  where id=p_game_id
  for update;

  if v_game.id is null then raise exception 'GAME_NOT_FOUND'; end if;

  if jsonb_typeof(coalesce(p_stats,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_starter_ids,'[]'::jsonb)) <> 'array'
     or jsonb_typeof(coalesce(p_discrepancies,'[]'::jsonb)) <> 'array' then
    raise exception 'BOXSCORE_PAYLOAD_INVALID';
  end if;

  if v_source_mode not in ('PRIMARY_BOXSCORE','MANUAL_OVERRIDE') then
    raise exception 'BOXSCORE_SOURCE_MODE_INVALID';
  end if;

  select count(*) into v_event_count
  from public.game_events ge
  where ge.game_id=p_game_id;

  if v_event_count > 0 and v_source_mode <> 'MANUAL_OVERRIDE' then
    raise exception 'BOXSCORE_EVENTS_REQUIRE_OVERRIDE_MODE';
  end if;

  if v_event_count > 0 and nullif(trim(coalesce(p_reason,'')),'') is null then
    raise exception 'BOXSCORE_OVERRIDE_REASON_REQUIRED';
  end if;

  if jsonb_array_length(coalesce(p_starter_ids,'[]'::jsonb)) > 5 then
    raise exception 'BOXSCORE_TOO_MANY_STARTERS';
  end if;

  for v_stat in
    select value from jsonb_array_elements(coalesce(p_stats,'[]'::jsonb))
  loop
    v_player_id := nullif(v_stat->>'player_id','')::uuid;
    if v_player_id is null then raise exception 'BOXSCORE_PLAYER_REQUIRED'; end if;

    if not public.iq_v3_player_eligible_on_date(
      v_player_id,
      v_game.team_season_id,
      v_game.date
    ) then
      raise exception 'PLAYER_NOT_ELIGIBLE_ON_GAME_DATE';
    end if;

    v_fg2m := coalesce(nullif(v_stat->>'fg2_made','')::integer,0);
    v_fg2a := coalesce(nullif(v_stat->>'fg2_attempted','')::integer,0);
    v_fg3m := coalesce(nullif(v_stat->>'fg3_made','')::integer,0);
    v_fg3a := coalesce(nullif(v_stat->>'fg3_attempted','')::integer,0);
    v_ftm := coalesce(nullif(v_stat->>'ft_made','')::integer,0);
    v_fta := coalesce(nullif(v_stat->>'ft_attempted','')::integer,0);

    if least(
      v_fg2m,v_fg2a,v_fg3m,v_fg3a,v_ftm,v_fta,
      coalesce(nullif(v_stat->>'minutes','')::integer,0),
      coalesce(nullif(v_stat->>'off_reb','')::integer,0),
      coalesce(nullif(v_stat->>'def_reb','')::integer,0),
      coalesce(nullif(v_stat->>'assists','')::integer,0),
      coalesce(nullif(v_stat->>'steals','')::integer,0),
      coalesce(nullif(v_stat->>'blocks_made','')::integer,0),
      coalesce(nullif(v_stat->>'turnovers','')::integer,0),
      coalesce(nullif(v_stat->>'fouls_committed','')::integer,0),
      coalesce(nullif(v_stat->>'fouls_drawn','')::integer,0)
    ) < 0 then
      raise exception 'BOXSCORE_NEGATIVE_VALUE';
    end if;

    if v_fg2m > v_fg2a or v_fg3m > v_fg3a or v_ftm > v_fta then
      raise exception 'BOXSCORE_MADE_EXCEEDS_ATTEMPTED';
    end if;

    v_total_points := v_total_points + (v_fg2m*2) + (v_fg3m*3) + v_ftm;

    insert into public.player_game_stats(
      game_id,player_id,starter,minutes,
      fg2_made,fg2_attempted,fg3_made,fg3_attempted,
      ft_made,ft_attempted,off_reb,def_reb,
      assists,steals,blocks,blocks_made,blocks_received,
      turnovers,fouls_committed,fouls_drawn,plus_minus,evaluation,points
    )
    values(
      p_game_id,
      v_player_id,
      coalesce((v_stat->>'starter')::boolean,false),
      coalesce(nullif(v_stat->>'minutes','')::numeric,0),
      v_fg2m,v_fg2a,v_fg3m,v_fg3a,v_ftm,v_fta,
      coalesce(nullif(v_stat->>'off_reb','')::integer,0),
      coalesce(nullif(v_stat->>'def_reb','')::integer,0),
      coalesce(nullif(v_stat->>'assists','')::integer,0),
      coalesce(nullif(v_stat->>'steals','')::integer,0),
      coalesce(nullif(v_stat->>'blocks_made','')::integer,0),
      coalesce(nullif(v_stat->>'blocks_made','')::integer,0),
      iq_private.received_blocks_for_write_v95(p_game_id,v_player_id,v_stat,v_fg2a::bigint-v_fg2m+v_fg3a::bigint-v_fg3m),
      coalesce(nullif(v_stat->>'turnovers','')::integer,0),
      coalesce(nullif(v_stat->>'fouls_committed','')::integer,0),
      coalesce(nullif(v_stat->>'fouls_drawn','')::integer,0),
      coalesce(nullif(v_stat->>'plus_minus','')::integer,0),
      coalesce(nullif(v_stat->>'evaluation','')::integer,0),
      (v_fg2m*2)+(v_fg3m*3)+v_ftm
    )
    on conflict (game_id,player_id)
    do update set
      starter=excluded.starter,
      minutes=excluded.minutes,
      fg2_made=excluded.fg2_made,
      fg2_attempted=excluded.fg2_attempted,
      fg3_made=excluded.fg3_made,
      fg3_attempted=excluded.fg3_attempted,
      ft_made=excluded.ft_made,
      ft_attempted=excluded.ft_attempted,
      off_reb=excluded.off_reb,
      def_reb=excluded.def_reb,
      assists=excluded.assists,
      steals=excluded.steals,
      blocks=excluded.blocks,
      blocks_made=excluded.blocks_made,
      blocks_received=excluded.blocks_received,
      turnovers=excluded.turnovers,
      fouls_committed=excluded.fouls_committed,
      fouls_drawn=excluded.fouls_drawn,
      plus_minus=excluded.plus_minus,
      evaluation=excluded.evaluation,
      points=excluded.points;
  end loop;

  if v_total_points <> coalesce(v_game.team_score,0) then
    raise exception 'BOXSCORE_TEAM_SCORE_MISMATCH expected=% actual=%',
      coalesce(v_game.team_score,0),v_total_points;
  end if;

  update public.games
  set starter_ids=coalesce(p_starter_ids,'[]'::jsonb)
  where id=p_game_id;

  insert into public.game_boxscore_corrections(
    game_id,actor_id,actor_role,source_mode,reason,discrepancies,stats_payload
  )
  values(
    p_game_id,
    auth.uid(),
    public.iq_v5_role_for_game(p_game_id),
    v_source_mode,
    nullif(trim(coalesce(p_reason,'')),''),
    coalesce(p_discrepancies,'[]'::jsonb),
    coalesce(p_stats,'[]'::jsonb)
  );

  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.iq_v7_save_manual_boxscore(p_game_id uuid, p_starter_ids uuid[] DEFAULT '{}'::uuid[], p_stats jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_game public.games%rowtype;
  v_role text;
  v_item jsonb;
  v_player_id uuid;
  v_count integer := 0;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if jsonb_typeof(coalesce(p_stats,'[]'::jsonb))<>'array' then
    raise exception 'BOXSCORE_STATS_MUST_BE_ARRAY';
  end if;

  select * into v_game
  from public.games
  where id=p_game_id
  for update;

  if v_game.id is null then raise exception 'GAME_NOT_FOUND'; end if;
  if upper(coalesce(v_game.edit_state,'OPEN'))<>'OPEN' then
    raise exception 'GAME_LOCKED';
  end if;

  v_role:=public.iq_v5_role_for_game(p_game_id);
  if coalesce(v_role,'') not in ('SUPERADMIN','ADMIN','ENTRENADOR','ANALISTA') then
    raise exception 'BOXSCORE_EDIT_DENIED';
  end if;

  if exists (
    select 1 from public.game_events ge where ge.game_id=p_game_id
  ) then
    raise exception 'BOXSCORE_DERIVED_FROM_PLAY_BY_PLAY';
  end if;

  foreach v_player_id in array coalesce(p_starter_ids,'{}'::uuid[])
  loop
    if not public.iq_v3_player_eligible_on_date(
      v_player_id,v_game.team_season_id,v_game.date
    ) then
      raise exception 'PLAYER_NOT_ELIGIBLE_ON_GAME_DATE';
    end if;
  end loop;

  for v_item in select value from jsonb_array_elements(coalesce(p_stats,'[]'::jsonb))
  loop
    v_player_id:=nullif(v_item->>'player_id','')::uuid;
    if v_player_id is null then raise exception 'BOXSCORE_PLAYER_REQUIRED'; end if;

    if not public.iq_v3_player_eligible_on_date(
      v_player_id,v_game.team_season_id,v_game.date
    ) then
      raise exception 'PLAYER_NOT_ELIGIBLE_ON_GAME_DATE';
    end if;

    insert into public.player_game_stats(
      game_id,player_id,starter,minutes,points,
      fg2_made,fg2_attempted,fg3_made,fg3_attempted,
      ft_made,ft_attempted,off_reb,def_reb,assists,steals,
      blocks,blocks_made,blocks_received,turnovers,fouls_committed,fouls_drawn
    )
    values(
      p_game_id,
      v_player_id,
      coalesce((v_item->>'starter')::boolean,false),
      coalesce(nullif(v_item->>'minutes','')::integer,0),
      coalesce(nullif(v_item->>'points','')::integer,0),
      coalesce(nullif(v_item->>'fg2_made','')::integer,0),
      coalesce(nullif(v_item->>'fg2_attempted','')::integer,0),
      coalesce(nullif(v_item->>'fg3_made','')::integer,0),
      coalesce(nullif(v_item->>'fg3_attempted','')::integer,0),
      coalesce(nullif(v_item->>'ft_made','')::integer,0),
      coalesce(nullif(v_item->>'ft_attempted','')::integer,0),
      coalesce(nullif(v_item->>'off_reb','')::integer,0),
      coalesce(nullif(v_item->>'def_reb','')::integer,0),
      coalesce(nullif(v_item->>'assists','')::integer,0),
      coalesce(nullif(v_item->>'steals','')::integer,0),
      coalesce(nullif(v_item->>'blocks','')::integer,0),
      coalesce(nullif(v_item->>'blocks','')::integer,0),
      iq_private.received_blocks_for_write_v95(p_game_id,v_player_id,v_item,coalesce(nullif(v_item->>'fg2_attempted','')::integer,0)::bigint-coalesce(nullif(v_item->>'fg2_made','')::integer,0)::bigint+coalesce(nullif(v_item->>'fg3_attempted','')::integer,0)::bigint-coalesce(nullif(v_item->>'fg3_made','')::integer,0)::bigint),
      coalesce(nullif(v_item->>'turnovers','')::integer,0),
      coalesce(nullif(v_item->>'fouls_committed','')::integer,0),
      coalesce(nullif(v_item->>'fouls_drawn','')::integer,0)
    )
    on conflict (game_id,player_id)
    do update set
      starter=excluded.starter,
      minutes=excluded.minutes,
      points=excluded.points,
      fg2_made=excluded.fg2_made,
      fg2_attempted=excluded.fg2_attempted,
      fg3_made=excluded.fg3_made,
      fg3_attempted=excluded.fg3_attempted,
      ft_made=excluded.ft_made,
      ft_attempted=excluded.ft_attempted,
      off_reb=excluded.off_reb,
      def_reb=excluded.def_reb,
      assists=excluded.assists,
      steals=excluded.steals,
      blocks=excluded.blocks,
      blocks_made=excluded.blocks_made,
      blocks_received=excluded.blocks_received,
      turnovers=excluded.turnovers,
      fouls_committed=excluded.fouls_committed,
      fouls_drawn=excluded.fouls_drawn;

    v_count:=v_count+1;
  end loop;

  update public.games
  set starter_ids=to_jsonb(coalesce(p_starter_ids,'{}'::uuid[]))
  where id=p_game_id;

  return jsonb_build_object(
    'game_id',p_game_id,
    'updated_players',v_count,
    'source','MANUAL_BOXSCORE'
  );
end;
$function$;

do $verify$ begin
 if (select coalesce(proacl::text,'') from pg_proc where oid='iq_v21_private.save_capture(uuid,integer,integer,uuid[],jsonb,jsonb,jsonb)'::regprocedure) is distinct from '{postgres=X/postgres}' then raise exception 'RECEIVED_BLOCKS_ACL_CHANGED:save_capture';end if;
 if (select coalesce(proacl::text,'') from pg_proc where oid='public.iq_core_ux_save_boxscore_correction(uuid,jsonb,jsonb,text,text,jsonb)'::regprocedure) is distinct from '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' then raise exception 'RECEIVED_BLOCKS_ACL_CHANGED:iq_core_ux_save_boxscore_correction';end if;
 if (select coalesce(proacl::text,'') from pg_proc where oid='public.iq_v7_save_manual_boxscore(uuid,uuid[],jsonb)'::regprocedure) is distinct from '{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}' then raise exception 'RECEIVED_BLOCKS_ACL_CHANGED:iq_v7_save_manual_boxscore';end if;
 if has_function_privilege('authenticated','iq_private.received_blocks_for_write_v95(uuid,uuid,jsonb,bigint)','EXECUTE') or has_function_privilege('anon','iq_private.received_blocks_for_write_v95(uuid,uuid,jsonb,bigint)','EXECUTE') then raise exception 'RECEIVED_BLOCKS_HELPER_EXPOSED';end if;
end;$verify$;
insert into pg_temp.v95_blocks_after select 'games',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.games x) q;
insert into pg_temp.v95_blocks_after select 'player_game_stats',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.player_game_stats x) q;
insert into pg_temp.v95_blocks_after select 'game_events',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_events x) q;
insert into pg_temp.v95_blocks_after select 'play_by_play_events',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.play_by_play_events x) q;
insert into pg_temp.v95_blocks_after select 'game_period_scores',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_period_scores x) q;
insert into pg_temp.v95_blocks_after select 'game_boxscore_corrections',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_boxscore_corrections x) q;
insert into pg_temp.v95_blocks_after select 'game_capture_write_audit',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.game_capture_write_audit x) q;
insert into pg_temp.v95_blocks_after select 'training_sessions',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.training_sessions x) q;
insert into pg_temp.v95_blocks_after select 'training_participants',count(*),coalesce(md5(string_agg(h,'' order by h)),md5('')) from (select md5(to_jsonb(x)::text) h from public.training_participants x) q;
do $preserve$ begin if exists(select 1 from pg_temp.v95_blocks_before b full join pg_temp.v95_blocks_after a using(table_name) where b.n is distinct from a.n or b.digest is distinct from a.digest) then raise exception 'RECEIVED_BLOCKS_HISTORICAL_DATA_CHANGED';end if;end;$preserve$;
do $test$
declare a uuid; g uuid:='00000000-0000-4000-8000-000000009596'; p uuid; ts uuid; team uuid; season uuid; d date; payload jsonb; rev bigint; result jsonb;
begin
 select id into a from public.user_profiles where global_role='SUPERADMIN' and public.iq_account_is_active_for_user(id) limit 1;
 if a is null then raise exception 'REHEARSAL_ADMIN_MISSING';end if;
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',a,'role','authenticated','email',(select email from public.user_profiles where id=a))::text,true);
 select gs.team_season_id,gs.team_id,t.legacy_season_id,gs.date,rm.player_id into ts,team,season,d,p
 from public.games gs join public.team_seasons t on t.id=gs.team_season_id join public.roster_memberships rm on rm.team_season_id=t.id
 where t.data_status='ACTIVE' and t.legacy_season_id is not null and iq_v21_private.player_eligible(gs.id,rm.player_id) and public.iq_v3_player_eligible_on_date(rm.player_id,t.id,gs.date)
 limit 1;
 if p is null or exists(select 1 from public.games where id=g) then raise exception 'REHEARSAL_SCOPE_MISSING';end if;
 insert into public.games(id,team_id,season_id,team_season_id,date,game_date,opponent,venue,team_score,opponent_score,our_score,opp_score,play_state,status,edit_state,periods,starter_ids,events,time,competition)
 values(g,team,season,ts,d,d,'Rollback-only received-block verification','Local',2,1,2,1,'FINISHED','Finalizado','OPEN','[]','[]','[]','','');
 payload:=jsonb_build_object('player_id',p,'minutes',10,'points',2,'fg2_made',1,'fg2_attempted',3,'blocks_received',1);
 perform public.iq_v7_save_manual_boxscore(g,'{}',jsonb_build_array(payload));
 if (select blocks_received from public.player_game_stats where game_id=g and player_id=p) is distinct from 1 then raise exception 'V7_RECEIVED_NOT_SAVED';end if;
 perform public.iq_v7_save_manual_boxscore(g,'{}',jsonb_build_array(payload-'blocks_received'));
 if (select blocks_received from public.player_game_stats where game_id=g and player_id=p) is distinct from 1 then raise exception 'V7_OMITTED_RESET';end if;
 perform public.iq_core_ux_save_boxscore_correction(g,'[]',jsonb_build_array(payload-'blocks_received'));
 if (select blocks_received from public.player_game_stats where game_id=g and player_id=p) is distinct from 1 then raise exception 'CORE_OMITTED_RESET';end if;
 perform public.iq_core_ux_save_boxscore_correction(g,'[]',jsonb_build_array(payload||'{"blocks_received":0}'::jsonb));
 if (select blocks_received from public.player_game_stats where game_id=g and player_id=p) is distinct from 0 then raise exception 'EXPLICIT_ZERO_NOT_SAVED';end if;
 begin perform public.iq_v7_save_manual_boxscore(g,'{}',jsonb_build_array(payload||'{"blocks_received":3}'::jsonb));raise exception 'INVALID_BLOCKS_ACCEPTED';exception when sqlstate '22023' then null;end;
 select capture_revision into rev from public.games where id=g;
 result:=public.iq_v62_save_game_capture(g,null,null,null,jsonb_build_array(payload),null,jsonb_build_array(
  jsonb_build_object('id','synthetic-made','player_id',p,'period',1,'action_type','fg2_made','points',2,'made',true),
  jsonb_build_object('id','synthetic-missed-one','player_id',p,'period',1,'action_type','fg2_attempted','points',0,'made',false),
  jsonb_build_object('id','synthetic-missed-two','player_id',p,'period',1,'action_type','fg2_attempted','points',0,'made',false),
  jsonb_build_object('id','synthetic-block','player_id',p,'period',1,'action_type','blocks_received','points',0,'made',false)),null,null,gen_random_uuid(),rev);
 if not exists(select 1 from public.player_game_stats where game_id=g and player_id=p and blocks_received=1 and fg2_attempted=3 and points=2) then raise exception 'V62_COUNTER_NOT_PERSISTED';end if;
 if (select count(*) from public.game_events where game_id=g and action_type='blocks_received')<>1 or (select count(*) from public.game_events where game_id=g)<>4 then raise exception 'V62_PBP_COUNTER_NOT_PERSISTED';end if;
 -- Omitting the counter and events in a subsequent authorized update retains both.
 select capture_revision into rev from public.games where id=g;
 perform public.iq_v62_save_game_capture(g,null,null,null,jsonb_build_array(payload-'blocks_received'),null,null,null,null,gen_random_uuid(),rev);
 if (select blocks_received from public.player_game_stats where game_id=g and player_id=p) is distinct from 1 or (select count(*) from public.game_events where game_id=g)<>4 then raise exception 'V62_PARTIAL_UPDATE_DATA_LOSS';end if;
end;$test$;
rollback;
select 'RECEIVED_BLOCKS_REAL_BACKEND_ROLLBACK_OK' as result,not exists(select 1 from public.games where id='00000000-0000-4000-8000-000000009596') as synthetic_game_not_persisted,to_regprocedure('iq_private.received_blocks_for_write_v95(uuid,uuid,jsonb,bigint)') is null as helper_not_persisted;