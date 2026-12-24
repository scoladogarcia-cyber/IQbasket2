-- V102: reconcile read projections and future derived valuation only.
-- No UPDATE/DELETE of historical sporting data. Preserve existing function
-- ownership, grants, search_path and security mode; fail atomically on drift.
begin;
do $migration$
declare signature text; fn regprocedure; old_def text; new_def text;
begin
  foreach signature in array array[
    'iq_private.development_cycle_evidence_snapshot(uuid,uuid)',
    'iq_private.family_dashboard_period_v91(uuid,uuid,date,date)',
    'iq_private.individual_progress_v94(uuid,text)',
    'public.iq_v10_family_development_context(uuid,uuid)',
    'public.iq_v16_development_cycle_snapshot(uuid,uuid)',
    'public.iq_v16_link_development_evidence(uuid,text,uuid,text)',
    'public.iq_v33_family_player_passport(uuid)',
    'public.iq_v8_family_player360_snapshot(uuid,uuid)',
    'public.iq_v8_family_player_passport(uuid)'
  ] loop
    fn:=to_regprocedure(signature);
    if fn is null then raise exception 'V102_MISSING_FUNCTION: %',signature; end if;
    old_def:=pg_get_functiondef(fn);
    new_def:=regexp_replace(old_def,'coalesce\(g\.game_date,\s*g\.date\)','coalesce(g.date,g.game_date)','gi');
    if old_def=new_def then raise exception 'V102_UNEXPECTED_DATE_PROJECTION: %',signature; end if;
    new_def:=regexp_replace(new_def,'coalesce\(pgs\.blocks,\s*pgs\.blocks_made,\s*0\)','coalesce(pgs.blocks_made,pgs.blocks,0)','gi');
    if signature='iq_private.individual_progress_v94(uuid,text)' then
      -- Existing authorization and scope are unchanged; opponent belongs to
      -- the same already-authorized match, not a teammate identity.
      new_def:=replace(new_def,'coalesce(g.date,g.game_date) as date,','coalesce(g.date,g.game_date) as date,g.opponent,');
      if position('as date,g.opponent,' in new_def)=0 then
        raise exception 'V102_UNEXPECTED_INDIVIDUAL_PROJECTION';
      end if;
    end if;
    execute new_def;
  end loop;
end
$migration$;

-- Same view columns and invoker/RLS boundary; canonical counters first.
create or replace view public.iq_passport_game_evidence_v68
with (security_invoker=true) as
select ps.player_id, ps.game_id, g.team_season_id as authorization_context_id,
       coalesce(g.date,g.game_date) as game_date, g.status as game_status,
       ps.minutes, ps.points, ps.assists,
       coalesce(ps.off_reb,ps.rebounds_offensive,0) as offensive_rebounds,
       coalesce(ps.def_reb,ps.rebounds_defensive,0) as defensive_rebounds,
       ps.steals, coalesce(ps.blocks_made,ps.blocks,0) as blocks, ps.turnovers,
       ps.fg2_made, ps.fg2_attempted, ps.fg3_made, ps.fg3_attempted, ps.ft_made, ps.ft_attempted
from public.player_game_stats ps join public.games g on g.id=ps.game_id
where lower(coalesce(g.status,'')) in ('finalizado','finalizada','finished','completed','finalized');

-- The live-capture RPC does not write evaluation. Recompute that derived
-- compatibility field from the saved canonical counters when an acta changes.
-- Do not infer missing components; no existing rows are backfilled.
create function iq_private.derive_saved_pir_v102()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.points is not null and new.blocks_received is not null
     and coalesce(new.blocks_made,new.blocks) is not null
     and new.fg2_made<=new.fg2_attempted and new.fg3_made<=new.fg3_attempted and new.ft_made<=new.ft_attempted then
    new.evaluation := new.points+new.off_reb+new.def_reb+new.assists+new.steals+
      coalesce(new.blocks_made,new.blocks)+new.fouls_drawn-
      (new.fg2_attempted-new.fg2_made+new.fg3_attempted-new.fg3_made+new.ft_attempted-new.ft_made)-
      new.turnovers-new.fouls_committed-new.blocks_received;
  end if;
  return new;
end $$;
revoke all on function iq_private.derive_saved_pir_v102() from public,anon,authenticated;

-- Rehearse on an isolated temporary row with the real schema: nothing enters
-- the live table, no game/roster/RBAC constraints are disabled.
create temporary table v102_pir_rehearsal (like public.player_game_stats including defaults) on commit drop;
create trigger v102_pir_check before insert or update on v102_pir_rehearsal
for each row execute function iq_private.derive_saved_pir_v102();
insert into v102_pir_rehearsal(game_id,player_id,points,fg2_made,fg2_attempted,fg3_made,fg3_attempted,
  ft_made,ft_attempted,off_reb,def_reb,assists,steals,blocks_made,blocks_received,turnovers,fouls_committed,fouls_drawn,evaluation)
values(gen_random_uuid(),gen_random_uuid(),6,3,4,0,0,0,0,2,5,7,4,0,0,2,0,0,0);
do $$ begin
  if (select evaluation from v102_pir_rehearsal) is distinct from 21 then raise exception 'V102_PIR_REHEARSAL_FAILED'; end if;
end $$;

create trigger trg_iq_v102_derive_saved_pir
before insert or update of points,fg2_made,fg2_attempted,fg3_made,fg3_attempted,ft_made,ft_attempted,
  off_reb,def_reb,assists,steals,blocks_made,blocks,blocks_received,turnovers,fouls_committed,fouls_drawn,evaluation
on public.player_game_stats for each row execute function iq_private.derive_saved_pir_v102();
commit;
