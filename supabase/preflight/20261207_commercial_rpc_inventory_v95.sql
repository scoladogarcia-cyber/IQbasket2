-- Read-only dependency review. Inventory exposed callable functions that may
-- access core rows outside direct RLS; don't automatically rewrite functions.
select n.nspname,p.proname,pg_get_function_identity_arguments(p.oid) args,p.prosecdef,
 has_function_privilege('authenticated',p.oid,'EXECUTE') as auth_exec,
 has_function_privilege('anon',p.oid,'EXECUTE') as anon_exec
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname in ('public','iq_private') and p.prokind='f'
 and p.prosrc ~* '\m(public\.)?(games|game_events|player_game_stats|game_period_scores|play_by_play_events|training_sessions|training_participants)\M'
 and (has_function_privilege('authenticated',p.oid,'EXECUTE') or has_function_privilege('anon',p.oid,'EXECUTE'))
order by n.nspname,p.proname,args;
