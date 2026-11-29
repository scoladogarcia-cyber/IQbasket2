-- Private per-account dashboard preference. No sporting data or relationships are changed.
begin;
create table if not exists iq_private.dashboard_player_preferences_v92 (
 user_id uuid primary key references public.user_profiles(id) on delete cascade,
 player_id uuid not null references public.players(id) on delete cascade
);
alter table iq_private.dashboard_player_preferences_v92 enable row level security;
revoke all on table iq_private.dashboard_player_preferences_v92 from public,anon,authenticated;
create or replace function iq_private.dashboard_preferred_player_v92()
returns uuid language sql stable security definer set search_path=''
as $$ select player_id from iq_private.dashboard_player_preferences_v92
 where user_id=auth.uid() and public.iq_v3_is_global_superadmin() $$;
revoke all on function iq_private.dashboard_preferred_player_v92() from public,anon,authenticated;
grant execute on function iq_private.dashboard_preferred_player_v92() to authenticated;
create or replace function public.iq_v92_dashboard_preferred_player()
returns uuid language sql stable security invoker set search_path=''
as $$ select iq_private.dashboard_preferred_player_v92() $$;
revoke all on function public.iq_v92_dashboard_preferred_player() from public,anon,authenticated;
grant execute on function public.iq_v92_dashboard_preferred_player() to authenticated;
commit;
