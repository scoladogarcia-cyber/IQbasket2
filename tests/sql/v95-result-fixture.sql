-- Additional synthetic schema for the score-only SQL contract, not production DDL.
alter table public.team_seasons add column legacy_season_id uuid, add column data_status text not null default 'ACTIVE';
create table public.games(id uuid primary key,team_id uuid not null,season_id uuid not null,team_season_id uuid not null references public.team_seasons(id),date date not null,game_date date,opponent text not null,venue text not null,team_score integer not null,opponent_score integer not null,our_score integer,opp_score integer,play_state text not null,status text not null,periods jsonb not null default '[]',starter_ids jsonb not null default '[]',events jsonb default '[]',quarter_scores_team jsonb default '[]',quarter_scores_opponent jsonb default '[]',period_scores jsonb default '{}',time text not null,competition text not null,edit_state text not null default 'OPEN',capture_revision bigint not null default 0);
create table public.game_period_scores(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.player_game_stats(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.game_events(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.play_by_play_events(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.lineup_game_stats(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.team_game_stats(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.game_lineup_events(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create table public.game_live_sessions(id uuid primary key default gen_random_uuid(),game_id uuid not null references public.games(id));
create function iq_private.can_mutate_team_season(s uuid) returns boolean language sql stable security definer set search_path='' as $f$ select public.iq_account_is_active() and exists(select 1 from public.team_seasons ts where ts.id=s and ts.data_status='ACTIVE' and (public.iq_v3_is_global_superadmin() or exists(select 1 from public.team_season_memberships m where m.user_id=auth.uid() and m.team_season_id=s and m.function_role='ENTRENADOR' and m.status='ACTIVE' and (m.valid_until is null or m.valid_until>now())))); $f$;
revoke all on function iq_private.can_mutate_team_season(uuid) from public,anon,authenticated;
-- Mimic production period projection; a row is written only on explicit promotion.
create function public.test_sync_periods() returns trigger language plpgsql as $f$ begin delete from public.game_period_scores where game_id=new.id; insert into public.game_period_scores(game_id) select new.id from jsonb_array_elements(new.periods);return new;end;$f$;
create trigger test_period_sync after insert or update of periods on public.games for each row execute function public.test_sync_periods();
