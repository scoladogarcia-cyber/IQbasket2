-- Fixed season/match cohort for private dashboards. Only aggregated metrics
-- are returned; no peer identity, distribution or raw observation leaves the DB.
create function iq_private.peer_benchmark_v98(p_player_id uuid,p_mode text,p_team_season_id uuid,p_game_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare history jsonb; result jsonb;
begin
 if auth.uid() is null or p_player_id is null or p_team_season_id is null or p_mode not in ('PLAYERS','FAMILIES') then
  raise exception 'BENCHMARK_DENIED' using errcode='42501';
 end if;
 -- The existing V94 boundary verifies active account, relationship, exact
 -- authorized historical contexts and paid individual history/stat features.
 history:=iq_private.individual_progress_v94(p_player_id,p_mode);
 if not exists(select 1 from pg_catalog.jsonb_array_elements(history->'seasons') s
  where s->>'team_season_id'=p_team_season_id::text and s->>'game_access'='true')
 or not exists(select 1 from pg_catalog.jsonb_array_elements(history->'games') g
  where g->>'team_season_id'=p_team_season_id::text and (p_game_id is null or g->>'game_id'=p_game_id::text)) then
  raise exception 'BENCHMARK_SCOPE_DENIED' using errcode='42501';
 end if;
 with raw as (
  select ps.player_id,ps.game_id,ps.minutes,ps.points,coalesce(ps.off_reb,ps.rebounds_offensive) ro,
  coalesce(ps.def_reb,ps.rebounds_defensive) rd,ps.assists ast,ps.steals stl,coalesce(ps.blocks_made,ps.blocks) blk,
  ps.turnovers tov,ps.fg2_made m2,ps.fg2_attempted a2,ps.fg3_made m3,ps.fg3_attempted a3,ps.ft_made mt,ps.ft_attempted at,
  ps.blocks_received ba,ps.fouls_committed pf,coalesce(ps.fouls_drawn,ps.fouls_received) fd
  from public.player_game_stats ps join public.games g on g.id=ps.game_id
  where g.team_season_id=p_team_season_id and (p_game_id is null or g.id=p_game_id)
    and (upper(g.play_state)='FINISHED' or (nullif(g.play_state,'') is null and upper(g.status) in ('FINALIZADO','FINISHED','COMPLETED','CLOSED','FINAL')))
 ), valid as (
  select player_id from raw group by player_id
  having count(*)=count(distinct game_id) and not bool_or(minutes is null or minutes<0 or (minutes=0 and greatest(points,ro,rd,ast,stl,blk,tov,a2,a3,at,ba,pf,fd)>0))
 ), sums as (
  select r.player_id,count(*) games,sum(minutes)::numeric mins,
   case when count(points)=count(*) and min(points)>=0 then sum(points)::numeric end pts,
   case when count(ro+rd)=count(*) and min(ro)>=0 and min(rd)>=0 then sum(ro+rd)::numeric end reb,
   case when count(ast)=count(*) and min(ast)>=0 then sum(ast)::numeric end ast,
   case when count(stl)=count(*) and min(stl)>=0 then sum(stl)::numeric end stl,
   case when count(blk)=count(*) and min(blk)>=0 then sum(blk)::numeric end blk,
   case when count(tov)=count(*) and min(tov)>=0 then sum(tov)::numeric end tov,
   case when count(m2+a2+m3+a3)=count(*) and min(m2)>=0 and min(m3)>=0 and bool_and(m2<=a2 and m3<=a3) then sum(m2+1.5*m3) end efg_num,
   case when count(a2+a3)=count(*) and min(a2)>=0 and min(a3)>=0 then sum(a2+a3)::numeric end fga,
   case when count(m3+a3)=count(*) and min(m3)>=0 and bool_and(m3<=a3) then sum(m3)::numeric end threem,
   case when count(a3)=count(*) and min(a3)>=0 then sum(a3)::numeric end threea,
   case when count(mt+at)=count(*) and min(mt)>=0 and bool_and(mt<=at) then sum(at)::numeric end fta,
   case when count(m2+a2+m3+a3+mt+at+ro+rd+ast+stl+blk+tov)=count(*) and
     least(min(m2),min(m3),min(mt),min(ro),min(rd),min(ast),min(stl),min(blk),min(tov))>=0
     and bool_and(m2<=a2 and m3<=a3 and mt<=at)
     then sum(coalesce(points,2*m2+3*m3+mt)+ro+rd+ast+stl+blk-(a2-m2+a3-m3+at-mt+tov))::numeric end eff,
   case when count(ba+pf+fd)=count(*) and least(min(ba),min(pf),min(fd))>=0 then sum(fd-ba-pf)::numeric end pir_delta
  from raw r join valid v on v.player_id=r.player_id where r.minutes>0 group by r.player_id
  having count(*)>=case when p_game_id is null then 3 else 1 end
 ), metrics as (
  select s.player_id,m.code,m.val
  from sums s cross join lateral (values
   ('PTS_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then pts*40/nullif(mins,0) end),
   ('REB_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then reb*40/nullif(mins,0) end),
   ('AST_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then ast*40/nullif(mins,0) end),
   ('STL_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then stl*40/nullif(mins,0) end),
   ('BLK_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then blk*40/nullif(mins,0) end),
   ('TOV_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then tov*40/nullif(mins,0) end),
   ('EFG_PCT',case when fga>=case when p_game_id is null then 15 else 3 end then 100*efg_num/nullif(fga,0) end),
   ('TS_PCT',case when efg_num is not null and fga>=case when p_game_id is null then 15 else 3 end then 100*pts/nullif(2*(fga+0.44*fta),0) end),
   ('THREE_PCT',case when threea>=case when p_game_id is null then 8 else 3 end then 100*threem/nullif(threea,0) end),
   ('PIR_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then (eff+pir_delta)*40/nullif(mins,0) end),
   ('EFF_PER40',case when mins>=case when p_game_id is null then 30 else 10 end then eff*40/nullif(mins,0) end)
  ) m(code,val) where m.val is not null
 ), peers as (
  select code,count(*) n,round(avg(val),1) mean,
   round((percentile_cont(.25) within group(order by val))::numeric,1) q25,
   round((percentile_cont(.5) within group(order by val))::numeric,1) median,
   round((percentile_cont(.75) within group(order by val))::numeric,1) q75
  from metrics where player_id<>p_player_id group by code having count(*)>=5
 )
 select coalesce(jsonb_agg(jsonb_build_object('code',code,'n',n,'mean',mean,'median',median,'q25',q25,'q75',q75) order by code),'[]'::jsonb) into result from peers;
 return jsonb_build_object('allowed',true,'metrics',result);
end $$;
revoke all on function iq_private.peer_benchmark_v98(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function iq_private.peer_benchmark_v98(uuid,text,uuid,uuid) to authenticated;
create function public.iq_v98_peer_benchmark(p_player_id uuid,p_mode text,p_team_season_id uuid,p_game_id uuid default null)
returns jsonb language sql stable security invoker set search_path='' as $$select iq_private.peer_benchmark_v98(p_player_id,p_mode,p_team_season_id,p_game_id)$$;
revoke all on function public.iq_v98_peer_benchmark(uuid,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.iq_v98_peer_benchmark(uuid,text,uuid,uuid) to authenticated;
