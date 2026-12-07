begin;
insert into public.user_profiles values('00000000-0000-4000-8000-000000000501',true,'SUPERADMIN'),('00000000-0000-4000-8000-000000000502',true,null),('00000000-0000-4000-8000-000000000503',true,null);
insert into public.clubs values('00000000-0000-4000-8000-000000000504');
insert into public.teams values('00000000-0000-4000-8000-000000000505','00000000-0000-4000-8000-000000000504');
insert into public.team_seasons(id,team_id,season_id,legacy_season_id) values('00000000-0000-4000-8000-000000000507','00000000-0000-4000-8000-000000000505','00000000-0000-4000-8000-000000000506','00000000-0000-4000-8000-000000000506');
insert into public.team_season_memberships values('00000000-0000-4000-8000-000000000502','00000000-0000-4000-8000-000000000507','ENTRENADOR','ACTIVE',now()-interval '1 day',null),('00000000-0000-4000-8000-000000000503','00000000-0000-4000-8000-000000000507','ENTRENADOR','ACTIVE',now()-interval '1 day',null);
insert into public.saas_billing_accounts values('00000000-0000-4000-8000-000000000508','ACTIVE','Synthetic');
insert into public.saas_billing_subjects values('00000000-0000-4000-8000-000000000509','00000000-0000-4000-8000-000000000508','TEAM',null,'00000000-0000-4000-8000-000000000505',null,'ACTIVE',now()-interval '1 day',null);
insert into public.saas_subscriptions values('00000000-0000-4000-8000-000000000511','00000000-0000-4000-8000-000000000508','00000000-0000-4000-8000-000000000510',true);
insert into public.saas_entitlement_catalog values('GAME_HISTORY','BOOLEAN',true),('LIVE_GAME','BOOLEAN',true),('TRAINING_MANAGEMENT','BOOLEAN',true);
insert into public.saas_plan_entitlements values('00000000-0000-4000-8000-000000000510','GAME_HISTORY','AUTHORIZED_STAFF',true),('00000000-0000-4000-8000-000000000510','LIVE_GAME','AUTHORIZED_STAFF',true),('00000000-0000-4000-8000-000000000510','TRAINING_MANAGEMENT','AUTHORIZED_STAFF',true);
insert into public.games(id,team_id,season_id,team_season_id,date,opponent,venue,team_score,opponent_score,play_state,status,time,competition) values('00000000-0000-4000-8000-000000000512','00000000-0000-4000-8000-000000000505','00000000-0000-4000-8000-000000000506','00000000-0000-4000-8000-000000000507',current_date,'Synthetic rival','Local',10,5,'FINISHED','Finalizado','','');
insert into public.training_sessions values('00000000-0000-4000-8000-000000000513','00000000-0000-4000-8000-000000000507','Synthetic session','ACTIVE');
insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000502','00000000-0000-4000-8000-000000000501','Synthetic pilot');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000503',true);
do $t$ begin
 if (select count(*) from public.games)<>1 or (select count(*) from public.training_sessions)<>1 then raise exception 'LEGACY_ACCESS_CHANGED';end if;
 perform public.test_legacy_game_edit('00000000-0000-4000-8000-000000000512','Legacy allowed');
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000502',true);
do $t$ begin
 if exists(select 1 from public.games) or exists(select 1 from public.training_sessions) then raise exception 'UNLICENSED_DIRECT_READ';end if;
 begin perform public.test_legacy_game_edit('00000000-0000-4000-8000-000000000512','Unlicensed definer');raise exception 'DEFINER_BYPASS';exception when insufficient_privilege then null;end;
 begin insert into public.training_sessions values(gen_random_uuid(),'00000000-0000-4000-8000-000000000507','Unauthorized','ACTIVE');raise exception 'UNLICENSED_INSERT';exception when insufficient_privilege then null;end;
 begin insert into public.game_events(game_id) values('00000000-0000-4000-8000-000000000512');raise exception 'UNLICENSED_DETAIL';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000501',true);
select public.iq_license_grant_v95('00000000-0000-4000-8000-000000000509','TEAMS',now()+interval '10 days','Synthetic enabled license');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000502',true);
do $t$ begin
 if (select count(*) from public.games)<>1 or (select count(*) from public.training_sessions)<>1 then raise exception 'LICENSED_READ_DENIED';end if;
 perform public.test_legacy_game_edit('00000000-0000-4000-8000-000000000512','Licensed definer');
 update public.training_sessions set title='Licensed change' where id='00000000-0000-4000-8000-000000000513';
 if not found then raise exception 'LICENSED_TRAINING_UPDATE_DENIED';end if;
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000501',true);
do $t$ declare l uuid;begin select (r->>'id')::uuid into l from jsonb_array_elements(public.iq_license_rows_v95('00000000-0000-4000-8000-000000000509')) r where r->>'product_id'='TEAMS';perform public.iq_license_revoke_v95(l,'Synthetic revoked');end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000502',true);
do $t$ begin
 if exists(select 1 from public.games) then raise exception 'REVOKED_READ';end if;
 begin perform public.test_legacy_game_edit('00000000-0000-4000-8000-000000000512','Revoked definer');raise exception 'REVOKED_WRITE';exception when insufficient_privilege then null;end;
end;$t$;
reset role;
do $t$ begin if (select opponent from public.games where id='00000000-0000-4000-8000-000000000512')<>'Licensed definer' then raise exception 'GAME_CORRUPTED';end if;if has_table_privilege('authenticated','iq_private.saas_license_enforcement_v95','INSERT') then raise exception 'SELF_ENROLLMENT';end if;end;$t$;
rollback;
select 'V95_CORE_COMMERCIAL_ENFORCEMENT_OK' as result;
