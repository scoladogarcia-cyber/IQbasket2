begin;
insert into public.user_profiles(id,active,global_role) values('00000000-0000-4000-8000-000000000801',true,'SUPERADMIN'),('00000000-0000-4000-8000-000000000802',true,null),('00000000-0000-4000-8000-000000000803',true,null),('00000000-0000-4000-8000-000000000804',false,null);
do $t$ begin
 begin insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000802','00000000-0000-4000-8000-000000000801','Unreviewed');raise exception 'UNREVIEWED_ENROLLMENT';exception when insufficient_privilege then null;end;
end;$t$;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000802',true);
do $t$ begin
 if public.iq_commercial_rollout_status_v95()->>'mode'<>'LEGACY' then raise exception 'LEGACY_CHANGED';end if;
 begin insert into iq_private.saas_rollout_user_reviews_v95(user_id,release_commit,reviewed_by,expires_at,scope_review_reference) values('00000000-0000-4000-8000-000000000802','0123456789abcdef0123456789abcdef01234567','00000000-0000-4000-8000-000000000801',now()+interval '1 day','Fake review');raise exception 'SELF_REVIEW_ALLOWED';exception when insufficient_privilege then null;end;
end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000801',true);
do $t$ begin if public.iq_commercial_rollout_status_v95()->>'mode'<>'ADMIN' then raise exception 'ADMIN_DENIED';end if;end;$t$;
reset role;
insert into iq_private.saas_rollout_release_v95(release_commit,approved_by,backup_reference,endpoint_audit_reference,restore_test_reference) values('0123456789abcdef0123456789abcdef01234567','00000000-0000-4000-8000-000000000801','Synthetic backup','Synthetic audit','Synthetic restore');
insert into iq_private.saas_rollout_user_reviews_v95(user_id,release_commit,reviewed_by,expires_at,scope_review_reference) values('00000000-0000-4000-8000-000000000802','0123456789abcdef0123456789abcdef01234567','00000000-0000-4000-8000-000000000801',now()+interval '1 day','Synthetic matrix'),('00000000-0000-4000-8000-000000000804','0123456789abcdef0123456789abcdef01234567','00000000-0000-4000-8000-000000000801',now()+interval '1 day','Synthetic inactive');
do $t$ begin
 begin insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000803','00000000-0000-4000-8000-000000000801','Unreviewed');raise exception 'UNREVIEWED_OTHER_ENROLLMENT';exception when insufficient_privilege then null;end;
 begin insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000804','00000000-0000-4000-8000-000000000801','Inactive');raise exception 'INACTIVE_ENROLLMENT';exception when insufficient_privilege then null;end;
end;$t$;
insert into iq_private.saas_license_enforcement_v95(user_id,activated_by,reason) values('00000000-0000-4000-8000-000000000802','00000000-0000-4000-8000-000000000801','Reviewed pilot');
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000802',true);
do $t$ begin if public.iq_commercial_rollout_status_v95()->>'mode'<>'STRICT' then raise exception 'STRICT_NOT_REPORTED';end if;end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000803',true);
do $t$ begin if public.iq_commercial_rollout_status_v95()->>'mode'<>'LEGACY' then raise exception 'OTHER_ENROLLED';end if;end;$t$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000804',true);
do $t$ begin if public.iq_commercial_rollout_status_v95()->>'status'<>'DENIED' then raise exception 'INACTIVE_ALLOWED';end if;end;$t$;
reset role;
delete from iq_private.saas_rollout_release_v95;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000802',true);
do $t$ begin if public.iq_commercial_rollout_status_v95()->>'mode'<>'STRICT' then raise exception 'RELEASE_PAUSE_DROPPED_ENFORCEMENT';end if;end;$t$;
reset role;
do $t$ begin if has_function_privilege('anon','public.iq_commercial_rollout_status_v95()','EXECUTE') then raise exception 'ANON_ROLLOUT';end if;end;$t$;
rollback;
select 'V95_CONTROLLED_ROLLOUT_OK' as result;
