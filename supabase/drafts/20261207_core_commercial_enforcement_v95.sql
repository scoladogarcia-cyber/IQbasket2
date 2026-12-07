-- DRAFT ONLY. Core commercial enforcement, with per-user explicit opt-in.
-- Empty rollout table: existing users retain current behavior. No public setter.
-- Do not enroll real users until all SECURITY DEFINER read paths and delegated
-- capture are covered and their migration is reviewed.
begin;
create table iq_private.saas_license_enforcement_v95 (
 user_id uuid primary key references public.user_profiles(id) on delete cascade,
 activated_at timestamptz not null default now(),
 activated_by uuid not null references public.user_profiles(id) on delete restrict,
 reason text not null check(length(trim(reason)) between 3 and 500)
);
alter table iq_private.saas_license_enforcement_v95 enable row level security;
revoke all on table iq_private.saas_license_enforcement_v95 from public,anon,authenticated;
create function iq_private.commercial_enforced_v95()
returns boolean language sql stable security definer set search_path=''
as $f$ select auth.uid() is not null and exists(select 1 from iq_private.saas_license_enforcement_v95 where user_id=auth.uid()); $f$;
revoke all on function iq_private.commercial_enforced_v95() from public,anon,authenticated;
-- All these predicates are ADDITIONAL restrictions, never permission grants.
create function iq_private.commercial_team_gate_v95(p_operation text,p_team_season uuid)
returns boolean language sql stable security definer set search_path=''
as $f$
 select case
  when auth.uid() is null or public.iq_account_is_active() is not true then false
  when not iq_private.commercial_enforced_v95() then true
  when public.iq_v3_is_global_superadmin() then true
  else exists(select 1 from public.team_seasons ts where ts.id=p_team_season
   and iq_private.product_operation_v95(p_operation,'TEAM',ts.team_id,ts.id) is true)
 end;
$f$;
revoke all on function iq_private.commercial_team_gate_v95(text,uuid) from public,anon,authenticated;
grant execute on function iq_private.commercial_team_gate_v95(text,uuid) to authenticated;
create function iq_private.commercial_game_gate_v95(p_operation text,p_game uuid)
returns boolean language sql stable security definer set search_path=''
as $f$
 select case when auth.uid() is null or public.iq_account_is_active() is not true then false
 when not iq_private.commercial_enforced_v95() then true
 when public.iq_v3_is_global_superadmin() then true
 else exists(select 1 from public.games g where g.id=p_game and iq_private.commercial_team_gate_v95(p_operation,g.team_season_id)) end;
$f$;
revoke all on function iq_private.commercial_game_gate_v95(text,uuid) from public,anon,authenticated;
grant execute on function iq_private.commercial_game_gate_v95(text,uuid) to authenticated;

-- Exact personal row read. Does not replace the baseline RLS scope.
create function iq_private.commercial_player_game_gate_v95(p_game uuid,p_player uuid)
returns boolean language sql stable security definer set search_path=''
as $f$
 select case when auth.uid() is null or public.iq_account_is_active() is not true then false
 when not iq_private.commercial_enforced_v95() then true
 when public.iq_v3_is_global_superadmin() then true
 else iq_private.commercial_game_gate_v95('BOXSCORE_READ',p_game)
 or exists(select 1 from public.games g where g.id=p_game
  and public.iq_v3_player_participated_in_team_season(p_player,g.team_season_id)
  and (iq_private.product_operation_v95('PLAYER_HOME','PLAYER',p_player,g.team_season_id)
   or iq_private.product_operation_v95('FAMILY_HOME','PLAYER',p_player,g.team_season_id))) end;
$f$;
revoke all on function iq_private.commercial_player_game_gate_v95(uuid,uuid) from public,anon,authenticated;
grant execute on function iq_private.commercial_player_game_gate_v95(uuid,uuid) to authenticated;

-- Direct REST uses restrictive RLS, ANDed with current permissive sports scope.
create policy iq_v95_commercial_select on public.games as restrictive for select to authenticated using (iq_private.commercial_team_gate_v95('GAME_READ',team_season_id));
create policy iq_v95_commercial_insert on public.games as restrictive for insert to authenticated with check (iq_private.commercial_team_gate_v95('GAME_CREATE',team_season_id));
create policy iq_v95_commercial_update on public.games as restrictive for update to authenticated using (iq_private.commercial_team_gate_v95('GAME_EDIT',team_season_id)) with check (iq_private.commercial_team_gate_v95('GAME_EDIT',team_season_id));
create policy iq_v95_commercial_delete on public.games as restrictive for delete to authenticated using (iq_private.commercial_team_gate_v95('GAME_DELETE',team_season_id));
create policy iq_v95_commercial_select on public.training_sessions as restrictive for select to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_READ',team_season_id));
create policy iq_v95_commercial_insert on public.training_sessions as restrictive for insert to authenticated with check (iq_private.commercial_team_gate_v95('TRAINING_CREATE',team_season_id));
create policy iq_v95_commercial_update on public.training_sessions as restrictive for update to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id)) with check (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id));
create policy iq_v95_commercial_delete on public.training_sessions as restrictive for delete to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_ARCHIVE',team_season_id));
create policy iq_v95_commercial_select on public.training_participants as restrictive for select to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_READ',team_season_id));
create policy iq_v95_commercial_insert on public.training_participants as restrictive for insert to authenticated with check (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id));
create policy iq_v95_commercial_update on public.training_participants as restrictive for update to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id)) with check (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id));
create policy iq_v95_commercial_delete on public.training_participants as restrictive for delete to authenticated using (iq_private.commercial_team_gate_v95('TRAINING_EDIT',team_season_id));
create policy iq_v95_commercial_select on public.game_period_scores as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('GAME_READ',game_id));
create policy iq_v95_commercial_insert on public.game_period_scores as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_update on public.game_period_scores as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id)) with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_delete on public.game_period_scores as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_select on public.player_game_stats as restrictive for select to authenticated using (iq_private.commercial_player_game_gate_v95(game_id,player_id));
create policy iq_v95_commercial_insert on public.player_game_stats as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_update on public.player_game_stats as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id)) with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_delete on public.player_game_stats as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_select on public.team_game_stats as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_READ',game_id));
create policy iq_v95_commercial_insert on public.team_game_stats as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_update on public.team_game_stats as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id)) with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_delete on public.team_game_stats as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_select on public.game_events as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('GAME_READ',game_id));
create policy iq_v95_commercial_insert on public.game_events as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_update on public.game_events as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id)) with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_delete on public.game_events as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_select on public.play_by_play_events as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('GAME_READ',game_id));
create policy iq_v95_commercial_insert on public.play_by_play_events as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_update on public.play_by_play_events as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id)) with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_delete on public.play_by_play_events as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_select on public.lineup_game_stats as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('LINEUPS_READ',game_id));
create policy iq_v95_commercial_insert on public.lineup_game_stats as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_update on public.lineup_game_stats as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id)) with check (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_delete on public.lineup_game_stats as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('BOXSCORE_EDIT',game_id));
create policy iq_v95_commercial_select on public.game_lineup_events as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('LINEUPS_READ',game_id));
create policy iq_v95_commercial_insert on public.game_lineup_events as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_update on public.game_lineup_events as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id)) with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_delete on public.game_lineup_events as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_select on public.game_live_sessions as restrictive for select to authenticated using (iq_private.commercial_game_gate_v95('GAME_READ',game_id));
create policy iq_v95_commercial_insert on public.game_live_sessions as restrictive for insert to authenticated with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_update on public.game_live_sessions as restrictive for update to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id)) with check (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));
create policy iq_v95_commercial_delete on public.game_live_sessions as restrictive for delete to authenticated using (iq_private.commercial_game_gate_v95('GAME_LIVE',game_id));

-- The write trigger covers direct SQL AND authenticated SECURITY DEFINER RPC
-- writes. No change to existing role checks, edit-state, lock or freeze guards.
-- Auth-less internal maintenance is not a consumer; authenticated opt-ins
-- cannot bypass the check by calling a definer function.
create function iq_private.guard_commercial_core_write_v95() returns trigger
language plpgsql security definer set search_path='' as $f$
declare v_old jsonb; v_new jsonb; v_op text; v_old_op text; v_kind text:=tg_argv[0]; v_id uuid;
begin
 if auth.uid() is null then
  if current_setting('role',true) in ('authenticated','anon') then raise exception 'COMMERCIAL_AUTH_REQUIRED' using errcode='42501';end if;
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 if not iq_private.commercial_enforced_v95() or public.iq_v3_is_global_superadmin() then
  if tg_op='DELETE' then return old;else return new;end if;
 end if;
 if tg_op<>'INSERT' then v_old:=to_jsonb(old);end if;
 if tg_op<>'DELETE' then v_new:=to_jsonb(new);end if;
 v_op:=case tg_op when 'INSERT' then tg_argv[1] when 'UPDATE' then tg_argv[2] else tg_argv[3] end;
 if tg_table_name='training_sessions' and tg_op='UPDATE' and upper(coalesce(v_new->>'status','')) in ('ARCHIVED','DELETED') and v_new->>'status' is distinct from v_old->>'status' then v_op:='TRAINING_ARCHIVE';end if;
 if v_kind='team' then
  if v_old is not null and iq_private.commercial_team_gate_v95(v_op,(v_old->>'team_season_id')::uuid) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';end if;
  if v_new is not null and iq_private.commercial_team_gate_v95(v_op,(v_new->>'team_season_id')::uuid) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';end if;
 else
  if v_old is not null then
   v_id:=(v_old->>'game_id')::uuid;
   -- Parent deletion has already passed GAME_DELETE. FK cascades remove child
   -- rows after the parent is gone; do not obstruct the confirmed deletion.
   if not (tg_op='DELETE' and not exists(select 1 from public.games g where g.id=v_id)) and iq_private.commercial_game_gate_v95(v_op,v_id) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';end if;
  end if;
  if v_new is not null and iq_private.commercial_game_gate_v95(v_op,(v_new->>'game_id')::uuid) is not true then raise exception 'COMMERCIAL_OPERATION_DENIED' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;else return new;end if;
end;$f$;
revoke all on function iq_private.guard_commercial_core_write_v95() from public,anon,authenticated;
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.games for each row execute function iq_private.guard_commercial_core_write_v95('team','GAME_CREATE','GAME_EDIT','GAME_DELETE');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.training_sessions for each row execute function iq_private.guard_commercial_core_write_v95('team','TRAINING_CREATE','TRAINING_EDIT','TRAINING_ARCHIVE');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.training_participants for each row execute function iq_private.guard_commercial_core_write_v95('team','TRAINING_EDIT','TRAINING_EDIT','TRAINING_EDIT');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.game_period_scores for each row execute function iq_private.guard_commercial_core_write_v95('game','BOXSCORE_EDIT','BOXSCORE_EDIT','BOXSCORE_EDIT');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.player_game_stats for each row execute function iq_private.guard_commercial_core_write_v95('game','BOXSCORE_EDIT','BOXSCORE_EDIT','BOXSCORE_EDIT');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.team_game_stats for each row execute function iq_private.guard_commercial_core_write_v95('game','BOXSCORE_EDIT','BOXSCORE_EDIT','BOXSCORE_EDIT');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.game_events for each row execute function iq_private.guard_commercial_core_write_v95('game','GAME_LIVE','GAME_LIVE','GAME_LIVE');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.play_by_play_events for each row execute function iq_private.guard_commercial_core_write_v95('game','GAME_LIVE','GAME_LIVE','GAME_LIVE');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.lineup_game_stats for each row execute function iq_private.guard_commercial_core_write_v95('game','BOXSCORE_EDIT','BOXSCORE_EDIT','BOXSCORE_EDIT');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.game_lineup_events for each row execute function iq_private.guard_commercial_core_write_v95('game','GAME_LIVE','GAME_LIVE','GAME_LIVE');
create trigger trg_iq_v95_commercial_write before insert or update or delete on public.game_live_sessions for each row execute function iq_private.guard_commercial_core_write_v95('game','GAME_LIVE','GAME_LIVE','GAME_LIVE');
-- No automatic migration or activation. No user-facing mode setter.
commit;
