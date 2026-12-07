-- DRAFT ONLY. Install after the V95 license and enforcement drafts. No automatic enrollment.
begin;
create table iq_private.saas_rollout_release_v95 (
 singleton boolean primary key default true check(singleton),
 release_commit text not null check(release_commit~'^[0-9a-f]{40}$'),
 approved_by uuid not null references public.user_profiles(id) on delete restrict,
 approved_at timestamptz not null default now(),
 backup_reference text not null check(length(trim(backup_reference)) between 3 and 250),
 endpoint_audit_reference text not null check(length(trim(endpoint_audit_reference)) between 3 and 250),
 restore_test_reference text not null check(length(trim(restore_test_reference)) between 3 and 250)
);
create table iq_private.saas_rollout_user_reviews_v95 (
 user_id uuid primary key references public.user_profiles(id) on delete restrict,
 release_commit text not null check(release_commit~'^[0-9a-f]{40}$'),
 reviewed_by uuid not null references public.user_profiles(id) on delete restrict,
 reviewed_at timestamptz not null default now(),
 expires_at timestamptz not null check(expires_at>reviewed_at),
 scope_review_reference text not null check(length(trim(scope_review_reference)) between 3 and 250)
);
alter table iq_private.saas_rollout_release_v95 enable row level security;
alter table iq_private.saas_rollout_user_reviews_v95 enable row level security;
revoke all on table iq_private.saas_rollout_release_v95,iq_private.saas_rollout_user_reviews_v95 from public,anon,authenticated;
create function iq_private.guard_rollout_enrollment_v95() returns trigger
language plpgsql security definer set search_path=''
as $f$ begin
 if not exists(
  select 1 from iq_private.saas_rollout_release_v95 a
  join iq_private.saas_rollout_user_reviews_v95 r on r.release_commit=a.release_commit
  join public.user_profiles reviewer on reviewer.id=r.reviewed_by
  join public.user_profiles approver on approver.id=a.approved_by
  join public.user_profiles target on target.id=r.user_id
  where a.singleton and r.user_id=new.user_id and r.reviewed_by=new.activated_by
    and a.approved_at<=now() and r.reviewed_at<=now() and r.expires_at>now()
    and reviewer.global_role='SUPERADMIN' and approver.global_role='SUPERADMIN'
    and public.iq_account_is_active_for_user(reviewer.id)
    and public.iq_account_is_active_for_user(approver.id)
    and public.iq_account_is_active_for_user(target.id)
    and coalesce(target.global_role,'')<>'SUPERADMIN'
 ) then raise exception 'ROLLOUT_REVIEW_REQUIRED' using errcode='42501';end if;
 return new;
end;$f$;
revoke all on function iq_private.guard_rollout_enrollment_v95() from public,anon,authenticated;
create trigger trg_v95_reviewed_enrollment before insert or update on iq_private.saas_license_enforcement_v95 for each row execute function iq_private.guard_rollout_enrollment_v95();
-- Self-only. Removing approval stops new enrollments without disabling previous ones.
create function iq_private.commercial_rollout_status_v95() returns jsonb
language plpgsql stable security definer set search_path=''
as $f$ begin
 if auth.uid() is null or public.iq_account_is_active() is not true then
  return jsonb_build_object('status','DENIED');
 end if;
 return jsonb_build_object('status','VERIFIED','userId',auth.uid(),'mode',
  case when public.iq_v3_is_global_superadmin() then 'ADMIN'
       when iq_private.commercial_enforced_v95() then 'STRICT' else 'LEGACY' end);
end;$f$;
revoke all on function iq_private.commercial_rollout_status_v95() from public,anon,authenticated;
grant execute on function iq_private.commercial_rollout_status_v95() to authenticated;
create function public.iq_commercial_rollout_status_v95() returns jsonb
language sql stable security invoker set search_path=''
as $f$ select iq_private.commercial_rollout_status_v95(); $f$;
revoke all on function public.iq_commercial_rollout_status_v95() from public,anon,authenticated;
grant execute on function public.iq_commercial_rollout_status_v95() to authenticated;
commit;
