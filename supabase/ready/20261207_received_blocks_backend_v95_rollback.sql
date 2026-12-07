-- Restore exact prior function definitions. Do not execute if subsequent function changes exist.
begin;
do $guard$ begin
 if position('iq_private.received_blocks_for_write_v95(' in pg_get_functiondef('iq_v21_private.save_capture(uuid,integer,integer,uuid[],jsonb,jsonb,jsonb)'::regprocedure))=0 then raise exception 'RECEIVED_BLOCKS_ROLLBACK_BASELINE_CHANGED';end if;
 if position('iq_private.received_blocks_for_write_v95(' in pg_get_functiondef('public.iq_core_ux_save_boxscore_correction(uuid,jsonb,jsonb,text,text,jsonb)'::regprocedure))=0 then raise exception 'RECEIVED_BLOCKS_ROLLBACK_BASELINE_CHANGED';end if;
 if position('iq_private.received_blocks_for_write_v95(' in pg_get_functiondef('public.iq_v7_save_manual_boxscore(uuid,uuid[],jsonb)'::regprocedure))=0 then raise exception 'RECEIVED_BLOCKS_ROLLBACK_BASELINE_CHANGED';end if;
end;$guard$;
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
        greatest(coalesce((v_item->>'blocks_received')::integer,0),0),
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
      coalesce(nullif(v_stat->>'blocks_received','')::integer,0),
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
      blocks,blocks_made,turnovers,fouls_committed,fouls_drawn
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
drop function iq_private.received_blocks_for_write_v95(uuid,uuid,jsonb,bigint);
commit;
