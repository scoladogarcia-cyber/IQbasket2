-- Run after the actual V95 draft SQL files. All records fictitious.
begin;
insert into public.user_profiles values ('00000000-0000-4000-8000-000000000001',true,'SUPERADMIN'),('00000000-0000-4000-8000-000000000002',true,null),('00000000-0000-4000-8000-000000000003',true,null),('00000000-0000-4000-8000-000000000004',true,null),('00000000-0000-4000-8000-000000000005',false,null),('00000000-0000-4000-8000-000000000006',true,null);
insert into public.clubs values('00000000-0000-4000-8000-000000000101');
insert into public.teams values('00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000101'),('00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000101');
insert into public.team_seasons values('00000000-0000-4000-8000-000000000104','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000107'),('00000000-0000-4000-8000-000000000105','00000000-0000-4000-8000-000000000103','00000000-0000-4000-8000-000000000107'),('00000000-0000-4000-8000-000000000106','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000108');
insert into public.players values('00000000-0000-4000-8000-000000000109'),('00000000-0000-4000-8000-000000000110');
insert into public.test_player_links values('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000109',true),('00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000110',true);
insert into public.test_participation values('00000000-0000-4000-8000-000000000109','00000000-0000-4000-8000-000000000104'),('00000000-0000-4000-8000-000000000110','00000000-0000-4000-8000-000000000105');
insert into public.team_season_memberships values
 ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000104','ENTRENADOR','ACTIVE',now()-interval '10 days',null),
 ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000104','ENTRENADOR','ACTIVE',now()-interval '10 days',now()-interval '1 day'),
 ('00000000-0000-4000-8000-000000000005','00000000-0000-4000-8000-000000000104','ENTRENADOR','ACTIVE',now()-interval '10 days',null);
insert into public.saas_billing_accounts values('00000000-0000-4000-8000-000000000111','ACTIVE','Synthetic A'),('00000000-0000-4000-8000-000000000112','ACTIVE','Synthetic B'),('00000000-0000-4000-8000-000000000113','ACTIVE','Synthetic family');
insert into public.saas_billing_subjects values
 ('00000000-0000-4000-8000-000000000114','00000000-0000-4000-8000-000000000111','TEAM',null,'00000000-0000-4000-8000-000000000102',null,'ACTIVE',now()-interval '10 days',null),
 ('00000000-0000-4000-8000-000000000115','00000000-0000-4000-8000-000000000112','TEAM',null,'00000000-0000-4000-8000-000000000102',null,'ACTIVE',now()-interval '10 days',null),
 ('00000000-0000-4000-8000-000000000116','00000000-0000-4000-8000-000000000113','PLAYER','00000000-0000-4000-8000-000000000109',null,null,'ACTIVE',now()-interval '10 days',null);
insert into public.saas_billing_account_members values('00000000-0000-4000-8000-000000000113','00000000-0000-4000-8000-000000000004','ACTIVE');
insert into public.saas_subscriptions values('00000000-0000-4000-8000-000000000120','00000000-0000-4000-8000-000000000111','00000000-0000-4000-8000-000000000117',true),('00000000-0000-4000-8000-000000000121','00000000-0000-4000-8000-000000000112','00000000-0000-4000-8000-000000000118',true),('00000000-0000-4000-8000-000000000122','00000000-0000-4000-8000-000000000113','00000000-0000-4000-8000-000000000119',true);
insert into public.saas_entitlement_catalog values('GAME_HISTORY','BOOLEAN',true),('PLAYER_PROFILE','BOOLEAN',true),('LIVE_GAME','BOOLEAN',true);
insert into public.saas_plan_entitlements values('00000000-0000-4000-8000-000000000118','GAME_HISTORY','AUTHORIZED_STAFF',true),('00000000-0000-4000-8000-000000000119','PLAYER_PROFILE','ACCOUNT_MEMBERS',true);
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $test$
begin
 if jsonb_array_length(public.iq_license_subjects_v95())<>3 then raise exception 'admin subject list'; end if;
 if jsonb_array_length(public.iq_saas_product_ids_v95(null,null,null)->'productIds')<>4 then raise exception 'global admin'; end if;
 perform public.iq_license_grant_v95('00000000-0000-4000-8000-000000000114','TEAMS',now()+interval '30 days','synthetic manual');
 perform public.iq_license_grant_v95('00000000-0000-4000-8000-000000000116','FAMILIES',now()+interval '30 days','synthetic family');
 begin
  perform public.iq_license_grant_v95('00000000-0000-4000-8000-000000000114','TEAMS',now()+interval '30 days','duplicate');
  raise exception 'DUPLICATE_NOT_REJECTED';
 exception when others then if sqlerrm<>'LICENSE_OVERLAP' then raise; end if;
 end;
 begin
  perform public.iq_license_grant_v95('00000000-0000-4000-8000-000000000114','FAMILIES',now()+interval '30 days','wrong scope');
  raise exception 'WRONG_SCOPE_NOT_REJECTED';
 exception when others then if sqlerrm<>'INVALID_PRODUCT_SCOPE' then raise; end if;
 end;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $test$
begin
 if not (public.iq_saas_product_ids_v95('TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104')->'productIds' ? 'TEAMS') then raise exception 'valid coach product'; end if;
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'cross-account entitlement leaked'; end if;
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000105') then raise exception 'forged season'; end if;
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000106') then raise exception 'wrong historical season'; end if;
 begin perform public.iq_license_subjects_v95(); raise exception 'NONADMIN_LIST_NOT_REJECTED'; exception when insufficient_privilege then null; end;
 begin perform public.iq_license_grant_v95('00000000-0000-4000-8000-000000000114','COACHES',now()+interval '10 days','forged grant'); raise exception 'NONADMIN_GRANT_NOT_REJECTED'; exception when insufficient_privilege then null; end;
 begin perform count(*) from iq_private.saas_product_licenses_v95; raise exception 'TABLE_READ_NOT_REJECTED'; exception when insufficient_privilege then null; end;
end;$test$;
reset role;
insert into public.saas_plan_entitlements values('00000000-0000-4000-8000-000000000117','GAME_HISTORY','AUTHORIZED_STAFF',true);
set local role authenticated;
do $test$
begin
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') is not true then raise exception 'same-account capability denied'; end if;
 if public.iq_product_operation_v95('GAME_CREATE','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'unlicensed capability'; end if;
 if public.iq_product_operation_v95('UNKNOWN','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'unknown operation'; end if;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
do $test$ begin
 if jsonb_array_length(public.iq_saas_product_ids_v95('TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104')->'productIds')<>0 then raise exception 'expired staff entitlement'; end if;
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'expired staff operation'; end if;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
do $test$ begin
 if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'inactive user operation'; end if;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
do $test$ begin
 if public.iq_product_operation_v95('FAMILY_READ','PLAYER','00000000-0000-4000-8000-000000000109',null) is not true then raise exception 'valid family denied'; end if;
 if public.iq_product_operation_v95('FAMILY_READ','PLAYER','00000000-0000-4000-8000-000000000110',null) then raise exception 'other child exposed'; end if;
 if public.iq_product_operation_v95('GAME_READ','PLAYER','00000000-0000-4000-8000-000000000109',null) then raise exception 'family broad team route'; end if;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
do $test$ declare v_id uuid; begin
 select (r->>'id')::uuid into v_id from jsonb_array_elements(public.iq_license_rows_v95('00000000-0000-4000-8000-000000000114')) r where r->>'product_id'='TEAMS';
 if v_id is null then raise exception 'license list'; end if;
 perform public.iq_license_revoke_v95(v_id,'synthetic revoke');
 if not exists(select 1 from jsonb_array_elements(public.iq_license_rows_v95('00000000-0000-4000-8000-000000000114')) r where r->>'effective_status'='REVOKED') then raise exception 'revocation history'; end if;
end;$test$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $test$ begin if public.iq_product_operation_v95('GAME_READ','TEAM','00000000-0000-4000-8000-000000000102','00000000-0000-4000-8000-000000000104') then raise exception 'revoked license operation'; end if; end;$test$;
reset role;
do $test$ begin
 if (select count(*) from iq_private.saas_license_audit_v95)<>3 then raise exception 'audit count'; end if;
 if has_function_privilege('anon','public.iq_saas_product_ids_v95(text,uuid,uuid)','EXECUTE') then raise exception 'anonymous RPC grant'; end if;
 if has_function_privilege('authenticated','iq_private.saas_boolean_for_account_v95(uuid,text,uuid,uuid,text)','EXECUTE') then raise exception 'private capability grant'; end if;
 if has_table_privilege('authenticated','iq_private.saas_product_licenses_v95','SELECT') then raise exception 'private table grant'; end if;
end;$test$;
rollback;
select 'V95_SYNTHETIC_DB_REHEARSAL_OK' as result;
