begin;
insert into public.user_profiles values('00000000-0000-4000-8000-000000000601',true,'SUPERADMIN'),('00000000-0000-4000-8000-000000000602',true,null),('00000000-0000-4000-8000-000000000603',true,null);
insert into public.clubs values('00000000-0000-4000-8000-000000000604');
insert into public.teams values('00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000604');
insert into public.team_seasons(id,team_id,season_id,legacy_season_id) values('00000000-0000-4000-8000-000000000607','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000606','00000000-0000-4000-8000-000000000606');
insert into public.team_season_memberships values('00000000-0000-4000-8000-000000000602','00000000-0000-4000-8000-000000000607','ENTRENADOR','ACTIVE',now()-interval '1 day',null),('00000000-0000-4000-8000-000000000603','00000000-0000-4000-8000-000000000607','ENTRENADOR','ACTIVE',now()-interval '1 day',null);
insert into public.saas_billing_accounts(id,status,display_name) values('00000000-0000-4000-8000-000000000608','ACTIVE','Synthetic A'),('00000000-0000-4000-8000-000000000609','ACTIVE','Synthetic B');
insert into public.saas_billing_subjects values('00000000-0000-4000-8000-000000000610','00000000-0000-4000-8000-000000000608','TEAM',null,'00000000-0000-4000-8000-000000000605',null,'ACTIVE',now()-interval '1 day',null),('00000000-0000-4000-8000-000000000611','00000000-0000-4000-8000-000000000609','TEAM',null,'00000000-0000-4000-8000-000000000605',null,'ACTIVE',now()-interval '1 day',null);
insert into public.saas_plans values('00000000-0000-4000-8000-000000000612','SYNTHETIC_A'),('00000000-0000-4000-8000-000000000613','SYNTHETIC_B');
insert into public.saas_subscriptions values('00000000-0000-4000-8000-000000000614','00000000-0000-4000-8000-000000000608','00000000-0000-4000-8000-000000000612',true),('00000000-0000-4000-8000-000000000615','00000000-0000-4000-8000-000000000609','00000000-0000-4000-8000-000000000613',true);
insert into public.saas_entitlement_catalog values('GAME_HISTORY','BOOLEAN',true),('EXPORT_MONTHLY_UNITS','INTEGER',true),('PRIVACY_CENTER','BOOLEAN',true),('UNMAPPED_FEATURE','BOOLEAN',true);
insert into public.saas_plan_entitlements(plan_id,entitlement_code,beneficiary_scope,boolean_value,integer_value) values
 ('00000000-0000-4000-8000-000000000612','GAME_HISTORY','AUTHORIZED_STAFF',false,null),('00000000-0000-4000-8000-000000000613','GAME_HISTORY','AUTHORIZED_STAFF',true,null),
 ('00000000-0000-4000-8000-000000000612','EXPORT_MONTHLY_UNITS','AUTHORIZED_STAFF',null,5),('00000000-0000-4000-8000-000000000613','EXPORT_MONTHLY_UNITS','AUTHORIZED_STAFF',null,100),
 ('00000000-0000-4000-8000-000000000613','PRIVACY_CENTER','AUTHORIZED_STAFF',true,null),('00000000-0000-4000-8000-000000000613','UNMAPPED_FEATURE','AUTHORIZED_STAFF',true,null);
insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000602','00000000-0000-4000-8000-000000000601','Synthetic pilot');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000601',true);
select public.iq_license_grant_v95('00000000-0000-4000-8000-000000000610','TEAMS',now()+interval '10 days','Synthetic A only');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000602',true);
do $t$ declare j jsonb;begin
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','GAME_HISTORY');
 if (j->>'boolean_value')::boolean is distinct from false or (j->>'billing_account_id')::uuid is distinct from '00000000-0000-4000-8000-000000000608'::uuid then raise exception 'CROSS_ACCOUNT_BOOLEAN';end if;
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','EXPORT_MONTHLY_UNITS');
 if (j->>'integer_value')::integer is distinct from 5 then raise exception 'CROSS_ACCOUNT_QUOTA';end if;
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','UNMAPPED_FEATURE');
 if j->>'billing_account_id' is not null then raise exception 'UNMAPPED_ALLOWED';end if;
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','PRIVACY_CENTER');
 if (j->>'boolean_value')::boolean is not true then raise exception 'PRIVACY_PAYWALL';end if;
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000603',true);
do $t$ declare j jsonb;begin
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','EXPORT_MONTHLY_UNITS');
 if (j->>'integer_value')::integer is distinct from 100 then raise exception 'LEGACY_QUOTA_CHANGED';end if;
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000601',true);
select public.iq_license_grant_v95('00000000-0000-4000-8000-000000000611','COACHES',now()+interval '10 days','Synthetic B license');
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000602',true);
do $t$ declare j jsonb;begin
 j:=public.test_entitlement_v95('TEAM','00000000-0000-4000-8000-000000000605','00000000-0000-4000-8000-000000000607','GAME_HISTORY');
 if (j->>'boolean_value')::boolean is not true or (j->>'billing_account_id')::uuid is distinct from '00000000-0000-4000-8000-000000000609'::uuid then raise exception 'SECOND_LICENSE_DENIED';end if;
end;$t$;
rollback;
select 'V95_GENERIC_ENTITLEMENT_ENFORCEMENT_OK' as result;
