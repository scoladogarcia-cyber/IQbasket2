-- DRAFT ONLY. Additive score-only lifecycle; preserve every existing match as FULL.
begin;
alter table public.games add column capture_detail text not null default 'FULL' check (capture_detail in ('FULL','RESULT_ONLY'));
create function iq_private.result_periods_valid_v95(p_periods jsonb,p_ours integer,p_theirs integer)
returns boolean language plpgsql immutable set search_path='' as $f$
declare i integer:=0; r jsonb; a integer; b integer; ta integer:=0; tb integer:=0;
begin
 if jsonb_typeof(p_periods) is distinct from 'array' then return false; end if;
 if jsonb_array_length(p_periods) not between 4 and 16 then return false; end if;
 for r in select value from jsonb_array_elements(p_periods) loop
  i:=i+1;
  if jsonb_typeof(r->'team_score') is distinct from 'number' or jsonb_typeof(r->'opponent_score') is distinct from 'number'
    or (r->>'team_score') !~ '^[0-9]{1,3}$' or (r->>'opponent_score') !~ '^[0-9]{1,3}$'
    or (r->>'period_number') is distinct from (case when i<=4 then i else i-4 end)::text
    or (r->>'period_type') is distinct from (case when i<=4 then 'quarter' else 'overtime' end)
    or (r->>'is_overtime') is distinct from (case when i<=4 then 'false' else 'true' end) then return false; end if;
  a:=(r->>'team_score')::integer;b:=(r->>'opponent_score')::integer;ta:=ta+a;tb:=tb+b;
 end loop;
 return ta=p_ours and tb=p_theirs;
end;$f$;
revoke all on function iq_private.result_periods_valid_v95(jsonb,integer,integer) from public,anon,authenticated;
create function iq_private.guard_result_only_v95() returns trigger
language plpgsql security definer set search_path='' as $f$
begin
 if tg_op='UPDATE' then
  if old.capture_detail='FULL' and new.capture_detail='RESULT_ONLY' then raise exception 'RESULT_DOWNGRADE_DENIED'; end if;
  if old.capture_detail='RESULT_ONLY' then
   if new.team_id is distinct from old.team_id or new.team_season_id is distinct from old.team_season_id or new.season_id is distinct from old.season_id then raise exception 'RESULT_SCOPE_IMMUTABLE'; end if;
   if new.capture_detail='FULL' then
    if old.edit_state<>'OPEN' or new.team_score<>old.team_score or new.opponent_score<>old.opponent_score or new.play_state<>'FINISHED'
      or iq_private.result_periods_valid_v95(new.periods,old.team_score,old.opponent_score) is not true then raise exception 'RESULT_PERIODS_REQUIRED'; end if;
   end if;
  end if;
 end if;
 if new.capture_detail='RESULT_ONLY' then
  if new.play_state<>'FINISHED' or new.team_score not between 0 and 999 or new.opponent_score not between 0 and 999 or new.team_score=new.opponent_score
    or new.periods is distinct from '[]'::jsonb or coalesce(new.events,'[]'::jsonb)<>'[]'::jsonb or new.starter_ids is distinct from '[]'::jsonb
    or coalesce(new.quarter_scores_team,'[]'::jsonb)<>'[]'::jsonb or coalesce(new.quarter_scores_opponent,'[]'::jsonb)<>'[]'::jsonb
    or coalesce(new.period_scores,'{}'::jsonb)<>'{}'::jsonb then raise exception 'RESULT_ONLY_REQUIRES_SCORE_WITHOUT_DETAILS'; end if;
  new.our_score:=new.team_score;new.opp_score:=new.opponent_score;
 end if;
 return new;
end;$f$;
revoke all on function iq_private.guard_result_only_v95() from public,anon,authenticated;
create trigger trg_iq_v95_result_only_guard before insert or update on public.games for each row execute function iq_private.guard_result_only_v95();
create function iq_private.guard_result_detail_v95() returns trigger
language plpgsql security definer set search_path='' as $f$
declare v_detail text;
begin
 select capture_detail into v_detail from public.games where id=new.game_id for share;
 if v_detail='RESULT_ONLY' then raise exception 'RESULT_ONLY_NO_DETAIL_ROWS'; end if;
 return new;
end;$f$;
revoke all on function iq_private.guard_result_detail_v95() from public,anon,authenticated;
create trigger trg_iq_v95_result_detail_guard before insert or update on public.game_period_scores for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.player_game_stats for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.game_events for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.play_by_play_events for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.lineup_game_stats for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.team_game_stats for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.game_lineup_events for each row execute function iq_private.guard_result_detail_v95();
create trigger trg_iq_v95_result_detail_guard before insert or update on public.game_live_sessions for each row execute function iq_private.guard_result_detail_v95();
-- Match existing authenticated, mutable team-season boundary; no service key in browser.
create function iq_private.result_require_scope_v95(p_team_season_id uuid)
returns public.team_seasons language plpgsql stable security definer set search_path='' as $f$
declare ts public.team_seasons%rowtype;
begin
 if auth.uid() is null or public.iq_account_is_active() is not true or iq_private.can_mutate_team_season(p_team_season_id) is not true then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 select * into ts from public.team_seasons where id=p_team_season_id and data_status='ACTIVE' and legacy_season_id is not null;
 if not found then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 return ts;
end;$f$;
revoke all on function iq_private.result_require_scope_v95(uuid) from public,anon,authenticated;
create function iq_private.result_validate_v95(p_date date,p_opponent text,p_venue text,p_ours integer,p_theirs integer)
returns void language plpgsql stable security invoker set search_path='' as $f$
begin
 if p_date is null or p_date>current_date+1 or p_opponent is null or length(trim(p_opponent)) not between 1 and 150 or p_venue is null or p_venue not in ('Local','Visitante')
 or p_ours is null or p_theirs is null or p_ours not between 0 and 999 or p_theirs not between 0 and 999 or p_ours=p_theirs then raise exception 'INVALID_FINAL_SCORE';end if;
end;$f$;
revoke all on function iq_private.result_validate_v95(date,text,text,integer,integer) from public,anon,authenticated;
create function iq_private.result_create_v95(p_id uuid,p_team_season_id uuid,p_date date,p_opponent text,p_venue text,p_ours integer,p_theirs integer)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare ts public.team_seasons%rowtype; g public.games%rowtype;
begin
 ts:=iq_private.result_require_scope_v95(p_team_season_id);
 perform iq_private.result_validate_v95(p_date,p_opponent,p_venue,p_ours,p_theirs);
 if p_id is null then raise exception 'REQUEST_ID_REQUIRED';end if;
 insert into public.games(id,team_id,season_id,team_season_id,date,game_date,opponent,venue,team_score,opponent_score,our_score,opp_score,play_state,status,capture_detail,periods,starter_ids,events,time,competition)
 values(p_id,ts.team_id,ts.legacy_season_id,ts.id,p_date,p_date,trim(p_opponent),p_venue,p_ours,p_theirs,p_ours,p_theirs,'FINISHED','Finalizado','RESULT_ONLY','[]','[]','[]','','') on conflict(id) do nothing;
 select * into g from public.games where id=p_id;
 if not found or g.capture_detail<>'RESULT_ONLY' or g.team_season_id<>ts.id or g.date<>p_date or g.opponent<>trim(p_opponent) or g.venue<>p_venue or g.team_score<>p_ours or g.opponent_score<>p_theirs then raise exception 'REQUEST_ID_CONFLICT';end if;
 return g.id;
end;$f$;
create function iq_private.result_update_v95(p_id uuid,p_revision bigint,p_date date,p_opponent text,p_venue text,p_ours integer,p_theirs integer)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare g public.games%rowtype;
begin
 if auth.uid() is null or public.iq_account_is_active() is not true then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 select * into g from public.games where id=p_id for update;
 if not found then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 perform iq_private.result_require_scope_v95(g.team_season_id);
 if g.capture_detail<>'RESULT_ONLY' or g.edit_state<>'OPEN' or g.capture_revision is distinct from p_revision then raise exception 'RESULT_CHANGED_OR_LOCKED';end if;
 perform iq_private.result_validate_v95(p_date,p_opponent,p_venue,p_ours,p_theirs);
 update public.games set date=p_date,game_date=p_date,opponent=trim(p_opponent),venue=p_venue,team_score=p_ours,opponent_score=p_theirs,capture_revision=capture_revision+1 where id=p_id;
 return p_id;
end;$f$;
create function iq_private.result_promote_v95(p_id uuid,p_revision bigint,p_periods jsonb)
returns uuid language plpgsql volatile security definer set search_path='' as $f$
declare g public.games%rowtype;
begin
 if auth.uid() is null or public.iq_account_is_active() is not true then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 select * into g from public.games where id=p_id for update;
 if not found then raise exception 'RESULT_SCOPE_DENIED' using errcode='42501';end if;
 perform iq_private.result_require_scope_v95(g.team_season_id);
 if g.capture_detail<>'RESULT_ONLY' or g.edit_state<>'OPEN' or g.capture_revision is distinct from p_revision then raise exception 'RESULT_CHANGED_OR_LOCKED';end if;
 if iq_private.result_periods_valid_v95(p_periods,g.team_score,g.opponent_score) is not true then raise exception 'RESULT_PERIODS_REQUIRED';end if;
 -- Existing AFTER periods trigger atomically projects the verified periods.
 update public.games set capture_detail='FULL',periods=p_periods,capture_revision=capture_revision+1 where id=p_id;
 return p_id;
end;$f$;
revoke all on function iq_private.result_create_v95(uuid,uuid,date,text,text,integer,integer) from public,anon,authenticated;
grant execute on function iq_private.result_create_v95(uuid,uuid,date,text,text,integer,integer) to authenticated;
create function public.iq_v95_result_create(p_id uuid,p_team_season_id uuid,p_date date,p_opponent text,p_venue text,p_ours integer,p_theirs integer) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.result_create_v95(p_id,p_team_season_id,p_date,p_opponent,p_venue,p_ours,p_theirs); $f$;
revoke all on function public.iq_v95_result_create(uuid,uuid,date,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.iq_v95_result_create(uuid,uuid,date,text,text,integer,integer) to authenticated;
revoke all on function iq_private.result_update_v95(uuid,bigint,date,text,text,integer,integer) from public,anon,authenticated;
grant execute on function iq_private.result_update_v95(uuid,bigint,date,text,text,integer,integer) to authenticated;
create function public.iq_v95_result_update(p_id uuid,p_revision bigint,p_date date,p_opponent text,p_venue text,p_ours integer,p_theirs integer) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.result_update_v95(p_id,p_revision,p_date,p_opponent,p_venue,p_ours,p_theirs); $f$;
revoke all on function public.iq_v95_result_update(uuid,bigint,date,text,text,integer,integer) from public,anon,authenticated;
grant execute on function public.iq_v95_result_update(uuid,bigint,date,text,text,integer,integer) to authenticated;
revoke all on function iq_private.result_promote_v95(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function iq_private.result_promote_v95(uuid,bigint,jsonb) to authenticated;
create function public.iq_v95_result_promote(p_id uuid,p_revision bigint,p_periods jsonb) returns uuid language sql volatile security invoker set search_path='' as $f$ select iq_private.result_promote_v95(p_id,p_revision,p_periods); $f$;
revoke all on function public.iq_v95_result_promote(uuid,bigint,jsonb) from public,anon,authenticated;
grant execute on function public.iq_v95_result_promote(uuid,bigint,jsonb) to authenticated;
create function public.iq_v95_result_only_supported() returns boolean language sql stable security invoker set search_path='' as $f$ select auth.uid() is not null and public.iq_account_is_active() is true; $f$;
revoke all on function public.iq_v95_result_only_supported() from public,anon,authenticated;
grant execute on function public.iq_v95_result_only_supported() to authenticated;
commit;
